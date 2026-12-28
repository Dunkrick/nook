import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import express from "express";
import { registerUser, loginUser } from "../services/auth.js";
import {
    getGoogleAuthUrl,
    getGithubAuthUrl,
    handleGoogleCallback,
    handleGithubCallback,
} from "../services/oauth.js";
import { validateRegisterCredentials, validateLoginCredentials } from "../validation/auth.js";
import { createRateLimiter } from "../middleware/rate-limit.js";
import { env } from "../config/env.js";
import type { AuthResponse } from "../types/auth.js";

const router = express.Router();

const OAUTH_STATE_COOKIE = "nook_oauth_state";
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const OAUTH_EXCHANGE_TTL_MS = 60 * 1000;

const pendingOAuthExchanges = new Map<
    string,
    { auth: AuthResponse; expiresAt: number }
>();

function pruneExpiredExchanges(now = Date.now()) {
    for (const [code, entry] of pendingOAuthExchanges) {
        if (entry.expiresAt <= now) {
            pendingOAuthExchanges.delete(code);
        }
    }
}

export function createOAuthExchangeCode(auth: AuthResponse, now = Date.now()): string {
    pruneExpiredExchanges(now);
    const code = randomUUID();
    pendingOAuthExchanges.set(code, {
        auth,
        expiresAt: now + OAUTH_EXCHANGE_TTL_MS,
    });
    return code;
}

export function consumeOAuthExchangeCode(code: string, now = Date.now()): AuthResponse | null {
    const entry = pendingOAuthExchanges.get(code);
    if (!entry) return null;

    pendingOAuthExchanges.delete(code);
    if (entry.expiresAt <= now) return null;

    return entry.auth;
}

function getAllowedOrigins(): string[] {
    return [
        env.FRONTEND_URL.replace(/\/$/, ""),
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ];
}

function getCookie(req: express.Request, name: string): string | null {
    const header = req.headers.cookie;
    if (!header) return null;

    for (const part of header.split(";")) {
        const idx = part.indexOf("=");
        if (idx === -1) continue;
        const key = part.slice(0, idx).trim();
        if (key === name) {
            try {
                return decodeURIComponent(part.slice(idx + 1).trim());
            } catch {
                return null;
            }
        }
    }

    return null;
}

function parseOriginFromRequest(req: express.Request): string | undefined {
    const rawOrigin = req.headers.origin;
    if (typeof rawOrigin === "string" && rawOrigin.trim()) {
        return rawOrigin.replace(/\/$/, "");
    }

    const referer = req.headers.referer;
    if (typeof referer === "string" && referer.trim()) {
        try {
            return new URL(referer).origin.replace(/\/$/, "");
        } catch {
            return undefined;
        }
    }

    return undefined;
}

function parseOAuthState(stateParam?: unknown): { nonce?: string; origin?: string } | null {
    if (typeof stateParam !== "string" || !stateParam.trim()) {
        return null;
    }

    try {
        const parsed = JSON.parse(
            Buffer.from(stateParam, "base64url").toString("utf-8")
        ) as unknown;

        if (typeof parsed !== "object" || parsed === null) return null;
        return parsed as { nonce?: string; origin?: string };
    } catch {
        return null;
    }
}

function createOAuthState(req: express.Request, res: express.Response): string {
    const nonce = randomBytes(32).toString("base64url");
    const allowedOrigins = getAllowedOrigins();
    const requestOrigin = parseOriginFromRequest(req);
    const origin =
        requestOrigin && allowedOrigins.includes(requestOrigin)
            ? requestOrigin
            : undefined;

    res.cookie(OAUTH_STATE_COOKIE, nonce, {
        httpOnly: true,
        sameSite: "lax",
        secure: env.BACKEND_URL.startsWith("https://"),
        maxAge: OAUTH_STATE_TTL_MS,
        path: "/",
    });

    return Buffer.from(
        JSON.stringify({ nonce, ...(origin ? { origin } : {}) })
    ).toString("base64url");
}

function verifyOAuthState(
    req: express.Request,
    res: express.Response,
    stateParam?: unknown,
): { valid: boolean; frontendUrl: string } {
    const fallbackUrl = env.FRONTEND_URL.replace(/\/$/, "");
    const allowedOrigins = getAllowedOrigins();
    const cookieNonce = getCookie(req, OAUTH_STATE_COOKIE);

    res.clearCookie(OAUTH_STATE_COOKIE, {
        httpOnly: true,
        sameSite: "lax",
        secure: env.BACKEND_URL.startsWith("https://"),
        path: "/",
    });

    const parsed = parseOAuthState(stateParam);
    const frontendUrl =
        parsed?.origin && allowedOrigins.includes(parsed.origin.replace(/\/$/, ""))
            ? parsed.origin.replace(/\/$/, "")
            : fallbackUrl;

    if (!cookieNonce || typeof parsed?.nonce !== "string") {
        return { valid: false, frontendUrl };
    }

    const expected = Buffer.from(cookieNonce, "utf-8");
    const actual = Buffer.from(parsed.nonce, "utf-8");
    const valid =
        expected.length === actual.length && timingSafeEqual(expected, actual);

    return { valid, frontendUrl };
}

const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 20,
    message: "Too many sign-in attempts. Please wait a few minutes and try again.",
});

router.post(
    "/register",
    authRateLimiter,
    validateRegisterCredentials,
    async (req, res) => {
        const result = await registerUser(req.body);
        res.status(201).json(result);
    }
);

router.post(
    "/login",
    authRateLimiter,
    validateLoginCredentials,
    async (req, res) => {
        const result = await loginUser(req.body);
        res.status(200).json(result);
    }
);

router.post("/oauth/exchange", authRateLimiter, (req, res) => {
    const code =
        typeof req.body === "object" && req.body !== null
            ? (req.body as { code?: unknown }).code
            : undefined;

    if (typeof code !== "string" || !code.trim()) {
        res.status(400).json({
            success: false,
            error: { message: "OAuth exchange code is required." },
        });
        return;
    }

    const auth = consumeOAuthExchangeCode(code.trim());
    if (!auth) {
        res.status(401).json({
            success: false,
            error: { message: "Sign-in link expired or already used. Try again." },
        });
        return;
    }

    res.status(200).json(auth);
});

router.get("/google", (req, res) => {
    const state = createOAuthState(req, res);
    const url = getGoogleAuthUrl(state);
    res.redirect(url);
});

router.get("/google/callback", async (req, res) => {
    const { code, error, state } = req.query;
    const { valid, frontendUrl } = verifyOAuthState(req, res, state);

    if (!valid) {
        return res.redirect(
            `${frontendUrl}/auth/callback?error=${encodeURIComponent("Invalid OAuth session. Please try signing in again.")}`
        );
    }

    if (error || !code || typeof code !== "string") {
        const errorMsg =
            typeof error === "string"
                ? error
                : "Google authentication was cancelled or failed.";
        return res.redirect(
            `${frontendUrl}/auth/callback?error=${encodeURIComponent(errorMsg)}`
        );
    }

    try {
        const result = await handleGoogleCallback(code);
        const exchangeCode = createOAuthExchangeCode(result);
        return res.redirect(
            `${frontendUrl}/auth/callback?code=${encodeURIComponent(exchangeCode)}`
        );
    } catch (err: unknown) {
        const message =
            err instanceof Error ? err.message : "Authentication failed.";
        return res.redirect(
            `${frontendUrl}/auth/callback?error=${encodeURIComponent(message)}`
        );
    }
});

router.get("/github", (req, res) => {
    const state = createOAuthState(req, res);
    const url = getGithubAuthUrl(state);
    res.redirect(url);
});

router.get("/github/callback", async (req, res) => {
    const { code, error, state } = req.query;
    const { valid, frontendUrl } = verifyOAuthState(req, res, state);

    if (!valid) {
        return res.redirect(
            `${frontendUrl}/auth/callback?error=${encodeURIComponent("Invalid OAuth session. Please try signing in again.")}`
        );
    }

    if (error || !code || typeof code !== "string") {
        const errorMsg =
            typeof error === "string"
                ? error
                : "GitHub authentication was cancelled or failed.";
        return res.redirect(
            `${frontendUrl}/auth/callback?error=${encodeURIComponent(errorMsg)}`
        );
    }

    try {
        const result = await handleGithubCallback(code);
        const exchangeCode = createOAuthExchangeCode(result);
        return res.redirect(
            `${frontendUrl}/auth/callback?code=${encodeURIComponent(exchangeCode)}`
        );
    } catch (err: unknown) {
        const message =
            err instanceof Error ? err.message : "Authentication failed.";
        return res.redirect(
            `${frontendUrl}/auth/callback?error=${encodeURIComponent(message)}`
        );
    }
});

export default router;
