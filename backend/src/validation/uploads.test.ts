import { describe, expect, it } from "vitest";
import { validateImageUpload } from "./uploads.js";

const MB = 1024 * 1024;

describe("validateImageUpload", () => {
    it("accepts JPEG images", () => {
        expect(() =>
            validateImageUpload({ contentType: "image/jpeg", size: 1 * MB }),
        ).not.toThrow();
    });

    it("accepts PNG images", () => {
        expect(() =>
            validateImageUpload({ contentType: "image/png", size: 1 * MB }),
        ).not.toThrow();
    });

    it("accepts WebP images", () => {
        expect(() =>
            validateImageUpload({ contentType: "image/webp", size: 1 * MB }),
        ).not.toThrow();
    });

    it("rejects an unsupported content type", () => {
        expect(() =>
            validateImageUpload({ contentType: "image/gif", size: 1 * MB }),
        ).toThrow("Only JPEG, PNG, and WebP images are supported.");
    });

    it("rejects a file over 10 MB", () => {
        expect(() =>
            validateImageUpload({ contentType: "image/jpeg", size: 10 * MB + 1 }),
        ).toThrow("Photo must be 10 MB or smaller.");
    });

    it("accepts a file exactly at the 10 MB limit", () => {
        expect(() =>
            validateImageUpload({ contentType: "image/jpeg", size: 10 * MB }),
        ).not.toThrow();
    });

    it("accepts valid magic bytes for JPEG, PNG, and WebP", () => {
        expect(() =>
            validateImageUpload({
                contentType: "image/jpeg",
                size: 4,
                buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
            }),
        ).not.toThrow();
        expect(() =>
            validateImageUpload({
                contentType: "image/png",
                size: 8,
                buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
            }),
        ).not.toThrow();
        expect(() =>
            validateImageUpload({
                contentType: "image/webp",
                size: 12,
                buffer: Buffer.from("RIFF0000WEBP", "ascii"),
            }),
        ).not.toThrow();
    });

    it("rejects spoofed content types when file bytes do not match", () => {
        expect(() =>
            validateImageUpload({
                contentType: "image/png",
                size: 16,
                buffer: Buffer.from("<script>alert(1)</script>"),
            }),
        ).toThrow("File contents do not match the declared image type.");
    });
});
