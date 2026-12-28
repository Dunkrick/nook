//middleware owns authentication
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

import { ValidationError } from "../lib/error.js";

export function authenticate(
    req: Request,
    _res: Response,
    next: NextFunction
) {
    //Read the Header and validate the format
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith("Bearer ")) {
        throw new ValidationError(
            "Authentication required",
            401
        );
    }
    //Extract the token
    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
        throw new ValidationError(
            "Authentication required",
            401
        );
    }

    //Read the secret
    const secret = env.JWT_SECRET;

    if (!secret) {
        throw new Error("JWT_SECRET is not configured");
    }

    //verify the token
    let payload: unknown;
    try {
        payload = jwt.verify(token, secret);
    } catch {
        throw new ValidationError(
            "Invalid or expired token",
            401
        );
    }

    const userId =
        typeof payload === "object" && payload !== null
            ? (payload as { userId?: unknown }).userId
            : undefined;

    if (typeof userId !== "number" || !Number.isInteger(userId) || userId <= 0) {
        throw new ValidationError(
            "Invalid or expired token",
            401
        );
    }

    //attach user payload to request
    req.user = {
        id: userId,
    };

    //continue
    next();
}