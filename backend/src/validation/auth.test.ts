import { describe, expect, it, vi } from "vitest";
import type { Request } from "express";
import { validateLoginCredentials, validateRegisterCredentials } from "./auth.js";

function makeReq(body: unknown) {
    return { body } as Request;
}

describe("auth validation", () => {
    it("normalizes email and trims name on valid registration", () => {
        const req = makeReq({
            name: "  Ada  ",
            email: "  ADA@Example.COM ",
            password: "strongpassword",
        });
        const next = vi.fn();

        validateRegisterCredentials(req, {} as never, next);

        expect(req.body.name).toBe("Ada");
        expect(req.body.email).toBe("ada@example.com");
        expect(next).toHaveBeenCalledTimes(1);
    });

    it("rejects invalid email addresses", () => {
        expect(() =>
            validateRegisterCredentials(makeReq({ name: "Ada", email: "not-an-email", password: "strongpassword" }), {} as never, vi.fn())
        ).toThrow("Enter a valid email address.");

        expect(() =>
            validateLoginCredentials(makeReq({ email: "bad", password: "strongpassword" }), {} as never, vi.fn())
        ).toThrow("Enter a valid email address.");
    });

    it("rejects short passwords on registration", () => {
        expect(() =>
            validateRegisterCredentials(makeReq({ name: "Ada", email: "ada@example.com", password: "short" }), {} as never, vi.fn())
        ).toThrow("Password must be at least 8 characters.");
    });

    it("rejects missing or non-object bodies cleanly", () => {
        expect(() =>
            validateLoginCredentials(makeReq(undefined), {} as never, vi.fn())
        ).toThrow("Request body must be a JSON object.");
    });
});
