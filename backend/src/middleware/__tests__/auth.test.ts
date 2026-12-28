import { describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { authenticate } from "../auth.js";
import { env } from "../../config/env.js";
import { ValidationError } from "../../lib/error.js";

function makeReq(authorization?: string): Request {
    return {
        headers: authorization === undefined ? {} : { authorization },
    } as Request;
}

describe("authenticate middleware", () => {
    const res = {} as Response;

    it("throws 401 when Authorization header is missing", () => {
        const next = vi.fn() as NextFunction;

        expect(() => authenticate(makeReq(), res, next)).toThrowError(ValidationError);
        try {
            authenticate(makeReq(), res, next);
        } catch (error) {
            expect((error as ValidationError).statusCode).toBe(401);
        }
        expect(next).not.toHaveBeenCalled();
    });

    it("throws 401 when Bearer token is empty", () => {
        const next = vi.fn() as NextFunction;

        try {
            authenticate(makeReq("Bearer   "), res, next);
            expect.unreachable("Should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(ValidationError);
            expect((error as ValidationError).statusCode).toBe(401);
        }
        expect(next).not.toHaveBeenCalled();
    });

    it("throws 401 for a malformed JWT", () => {
        const next = vi.fn() as NextFunction;

        try {
            authenticate(makeReq("Bearer invalid.jwt.token"), res, next);
            expect.unreachable("Should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(ValidationError);
            expect((error as ValidationError).statusCode).toBe(401);
            expect((error as ValidationError).message).toBe("Invalid or expired token");
        }
        expect(next).not.toHaveBeenCalled();
    });

    it("throws 401 for an expired JWT", () => {
        const token = jwt.sign({ userId: 7 }, env.JWT_SECRET, { expiresIn: -10 });
        const next = vi.fn() as NextFunction;

        try {
            authenticate(makeReq(`Bearer ${token}`), res, next);
            expect.unreachable("Should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(ValidationError);
            expect((error as ValidationError).statusCode).toBe(401);
            expect((error as ValidationError).message).toBe("Invalid or expired token");
        }
        expect(next).not.toHaveBeenCalled();
    });

    it("throws 401 when JWT payload lacks a valid positive integer userId", () => {
        const token = jwt.sign({ userId: "abc" }, env.JWT_SECRET);
        const next = vi.fn() as NextFunction;

        try {
            authenticate(makeReq(`Bearer ${token}`), res, next);
            expect.unreachable("Should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(ValidationError);
            expect((error as ValidationError).statusCode).toBe(401);
        }
        expect(next).not.toHaveBeenCalled();
    });

    it("attaches req.user and calls next for a valid JWT", () => {
        const token = jwt.sign({ userId: 42 }, env.JWT_SECRET, { expiresIn: "1h" });
        const req = makeReq(`Bearer ${token}`);
        const next = vi.fn() as NextFunction;

        authenticate(req, res, next);

        expect(req.user).toEqual({ id: 42 });
        expect(next).toHaveBeenCalledTimes(1);
    });
});
