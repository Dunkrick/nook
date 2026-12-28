import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { handleGoogleCallback, getGoogleAuthUrl } = vi.hoisted(() => ({
    handleGoogleCallback: vi.fn(),
    getGoogleAuthUrl: vi.fn((state?: string) => `https://accounts.google.com/o/oauth2/v2/auth?state=${encodeURIComponent(state ?? "")}`),
}));

vi.mock("../../services/oauth.js", () => ({
    getGoogleAuthUrl,
    getGithubAuthUrl: vi.fn(() => "https://github.com/login/oauth/authorize"),
    handleGoogleCallback,
    handleGithubCallback: vi.fn(),
}));

import authRouter, {
    consumeOAuthExchangeCode,
    createOAuthExchangeCode,
} from "../auth.js";

function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use("/auth", authRouter);
    return app;
}

describe("OAuth routes security", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("sets HttpOnly CSRF cookie and tolerates malformed Referer", async () => {
        const app = createTestApp();
        const res = await request(app)
            .get("/auth/google")
            .set("Referer", "not-a-valid-url");

        expect(res.status).toBe(302);
        const setCookie = res.headers["set-cookie"] as unknown as string[] | undefined;
        expect(setCookie?.[0]).toContain("nook_oauth_state=");
        expect(setCookie?.[0]).toContain("HttpOnly");
    });

    it("rejects callback without matching CSRF nonce cookie", async () => {
        const app = createTestApp();
        const forgedState = Buffer.from(JSON.stringify({ origin: "http://localhost:5173" })).toString("base64url");

        const res = await request(app)
            .get(`/auth/google/callback?code=valid-code&state=${forgedState}`);

        expect(res.status).toBe(302);
        expect(res.headers.location).toContain("error=");
        expect(res.headers.location).not.toContain("token=");
        expect(handleGoogleCallback).not.toHaveBeenCalled();
    });

    it("redirects with a single-use code instead of a JWT when CSRF nonce matches", async () => {
        handleGoogleCallback.mockResolvedValue({
            token: "secret-jwt-value",
            user: { id: 7, name: "Ada", email: "ada@example.com" },
        });
        const app = createTestApp();

        const startRes = await request(app)
            .get("/auth/google")
            .set("Origin", "http://localhost:5173");
        const setCookieHeader = (startRes.headers["set-cookie"] as unknown as string[])[0];
        const cookiePair = setCookieHeader.split(";")[0];
        const state = new URL(startRes.headers.location).searchParams.get("state")!;

        const cbRes = await request(app)
            .get(`/auth/google/callback?code=provider-code&state=${encodeURIComponent(state)}`)
            .set("Cookie", cookiePair);

        expect(cbRes.status).toBe(302);
        const callbackUrl = new URL(cbRes.headers.location);
        expect(callbackUrl.searchParams.get("token")).toBeNull();
        const exchangeCode = callbackUrl.searchParams.get("code");
        expect(exchangeCode).toBeTruthy();

        const exchangeRes = await request(app)
            .post("/auth/oauth/exchange")
            .send({ code: exchangeCode });
        expect(exchangeRes.status).toBe(200);
        expect(exchangeRes.body).toEqual({
            token: "secret-jwt-value",
            user: { id: 7, name: "Ada", email: "ada@example.com" },
        });

        // Second use of the same code must fail
        const replayRes = await request(app)
            .post("/auth/oauth/exchange")
            .send({ code: exchangeCode });
        expect(replayRes.status).toBe(401);
    });

    it("rejects expired exchange codes", () => {
        const auth = {
            token: "t",
            user: { id: 1, name: "Ada", email: "ada@example.com" },
        };
        const code = createOAuthExchangeCode(auth, 1000);
        expect(consumeOAuthExchangeCode(code, 61_001)).toBeNull();
    });
});
