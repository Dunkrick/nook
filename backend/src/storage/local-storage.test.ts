import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocalStorage } from "./local-storage.js";

describe("LocalStorage", () => {
    let tempDir: string;

    beforeEach(async () => {
        tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "nook-local-storage-"));
    });

    afterEach(async () => {
        await fs.rm(tempDir, { recursive: true, force: true });
    });

    it("saves uploaded file buffer to disk and returns a signed read URL", async () => {
        const storage = new LocalStorage({
            baseDir: tempDir,
            baseUrl: "https://example.com/api",
            signingSecret: "test-signing-secret",
        });

        const buffer = Buffer.from("fake-image-bytes");
        const key = "uploads/users/42/photo.jpg";

        const result = await storage.upload(buffer, {
            key,
            contentType: "image/jpeg",
        });

        expect(result.key).toBe(key);
        expect(result.contentType).toBe("image/jpeg");
        expect(result.size).toBe(buffer.length);

        const parsed = new URL(result.url);
        expect(parsed.origin + parsed.pathname).toBe("https://example.com/api/uploads/file");
        expect(parsed.searchParams.get("key")).toBe(key);
        expect(parsed.searchParams.get("expires")).toBeTruthy();
        expect(parsed.searchParams.get("sig")).toMatch(/^[0-9a-f]{64}$/);

        const writtenBytes = await fs.readFile(path.join(tempDir, key));
        expect(writtenBytes.toString()).toBe("fake-image-bytes");
    });

    it("generates and verifies expiring signed URLs and blocks tampering", async () => {
        const storage = new LocalStorage({
            baseDir: tempDir,
            baseUrl: "https://example.com/api",
            signingSecret: "test-signing-secret",
        });

        const key = "uploads/users/42/photo.jpg";
        const url = await storage.getSignedReadUrl(key, 900);
        const parsed = new URL(url);
        const expires = parsed.searchParams.get("expires")!;
        const sig = parsed.searchParams.get("sig")!;

        const verified = storage.verifySignedReadPath(key, expires, sig);
        expect(verified).toBe(path.join(path.resolve(tempDir), key));

        // Tampered key fails verification
        expect(storage.verifySignedReadPath("uploads/users/99/photo.jpg", expires, sig)).toBeNull();
        // Tampered signature fails verification
        expect(storage.verifySignedReadPath(key, expires, "0".repeat(64))).toBeNull();
        // Expired URL fails verification
        expect(storage.verifySignedReadPath(key, expires, sig, Number(expires) + 1)).toBeNull();
    });

    it("rejects path traversal keys", async () => {
        const storage = new LocalStorage({
            baseDir: tempDir,
            baseUrl: "https://example.com/api",
            signingSecret: "test-signing-secret",
        });

        await expect(
            storage.upload(Buffer.from("x"), {
                key: "../escape.jpg",
                contentType: "image/jpeg",
            })
        ).rejects.toThrow("Invalid storage key.");

        await expect(storage.getSignedReadUrl("../escape.jpg", 900)).rejects.toThrow("Invalid storage key.");
    });

    it("deletes stored files and ignores missing ones", async () => {
        const storage = new LocalStorage({
            baseDir: tempDir,
            baseUrl: "https://example.com/api",
            signingSecret: "test-signing-secret",
        });

        const key = "uploads/users/42/photo.jpg";
        await storage.upload(Buffer.from("fake"), { key, contentType: "image/jpeg" });
        await storage.delete(key);

        await expect(fs.access(path.join(tempDir, key))).rejects.toThrow();
        await expect(storage.delete(key)).resolves.toBeUndefined();
    });
});
