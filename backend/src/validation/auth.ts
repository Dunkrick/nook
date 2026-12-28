import type { NextFunction, Request, Response } from "express";
import { ValidationError } from "../lib/error.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

function getBodyObject(body: unknown): Record<string, unknown> {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        throw new ValidationError("Request body must be a JSON object.");
    }
    return body as Record<string, unknown>;
}

function normalizeEmail(raw: unknown): string {
    if (typeof raw !== "string" || !raw.trim()) {
        throw new ValidationError("Email is required");
    }
    const email = raw.trim().toLowerCase();
    if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
        throw new ValidationError("Enter a valid email address.");
    }
    return email;
}

export function validateLoginCredentials(
    req: Request,
    _res: Response,
    next: NextFunction
) {
    const body = getBodyObject(req.body);
    const email = normalizeEmail(body.email);

    if (typeof body.password !== "string" || !body.password.trim()) {
        throw new ValidationError("Password is required");
    }

    req.body.email = email;
    next();
}

export function validateRegisterCredentials(
    req: Request,
    _res: Response,
    next: NextFunction
) {
    const body = getBodyObject(req.body);

    if (typeof body.name !== "string" || !body.name.trim()) {
        throw new ValidationError("Name is required");
    }

    const email = normalizeEmail(body.email);

    if (typeof body.password !== "string" || body.password.length === 0) {
        throw new ValidationError("Password is required");
    }

    if (body.password.length < MIN_PASSWORD_LENGTH) {
        throw new ValidationError(
            `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
        );
    }

    if (body.password.length > MAX_PASSWORD_LENGTH) {
        throw new ValidationError(
            `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`
        );
    }

    req.body.name = body.name.trim();
    req.body.email = email;
    next();
}
