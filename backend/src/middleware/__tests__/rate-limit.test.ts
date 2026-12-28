import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { createRateLimiter } from "../rate-limit.js";

function makeRes() {
    const res = {
        statusCode: 200,
        headers: {} as Record<string, string>,
        body: undefined as unknown,
        setHeader(name: string, value: string) {
            this.headers[name] = value;
        },
        status(code: number) {
            this.statusCode = code;
            return this;
        },
        json(payload: unknown) {
            this.body = payload;
            return this;
        },
    };
    return res as unknown as Response & {
        statusCode: number;
        headers: Record<string, string>;
        body: unknown;
    };
}

describe("createRateLimiter", () => {
    it("blocks requests over max within window with 429 and Retry-After", () => {
        const limiter = createRateLimiter({ windowMs: 60_000, max: 2 });
        const req = { ip: "1.2.3.4" } as Request;
        const next = vi.fn();

        limiter(req, makeRes(), next);
        limiter(req, makeRes(), next);
        const blockedRes = makeRes();
        limiter(req, blockedRes, next);

        expect(next).toHaveBeenCalledTimes(2);
        expect(blockedRes.statusCode).toBe(429);
        expect(blockedRes.headers["Retry-After"]).toBeTruthy();
    });
});
