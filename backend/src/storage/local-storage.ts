import { createHmac, timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ObjectStorage, StoredObject } from "./object-storage.js";
import { env } from "../config/env.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_UPLOAD_URL_TTL_SECONDS = 900;

export interface LocalStorageOptions {
    baseDir?: string;
    baseUrl?: string;
    signingSecret?: string;
}

export class LocalStorage implements ObjectStorage {
    private readonly baseDir: string;
    private readonly baseUrl: string;
    private readonly signingSecret: string;

    constructor(options?: LocalStorageOptions) {
        this.baseDir = path.resolve(
            options?.baseDir ?? path.resolve(__dirname, "../../public"),
        );
        this.baseUrl = (options?.baseUrl ?? env.BACKEND_URL).replace(/\/+$/, "");
        this.signingSecret = options?.signingSecret ?? env.JWT_SECRET;
    }

    private normalizeKey(key: string): string {
        return key.replace(/^\/+/, "");
    }

    private resolveContainedPath(key: string): string | null {
        const cleanKey = this.normalizeKey(key);
        if (!cleanKey || cleanKey.includes("\0")) {
            return null;
        }
        const resolved = path.resolve(this.baseDir, cleanKey);
        if (!resolved.startsWith(`${this.baseDir}${path.sep}`)) {
            return null;
        }
        return resolved;
    }

    private sign(key: string, expires: number): string {
        return createHmac("sha256", this.signingSecret)
            .update(`${key}:${expires}`)
            .digest("hex");
    }

    verifySignedReadPath(
        key: string,
        expiresParam: string,
        sigParam: string,
        nowSeconds = Math.floor(Date.now() / 1000),
    ): string | null {
        const cleanKey = this.normalizeKey(key);
        const expires = Number(expiresParam);
        if (
            !cleanKey ||
            !Number.isInteger(expires) ||
            expires < nowSeconds ||
            !/^[0-9a-f]{64}$/i.test(sigParam)
        ) {
            return null;
        }

        const expected = Buffer.from(this.sign(cleanKey, expires), "hex");
        const provided = Buffer.from(sigParam, "hex");
        if (
            expected.length !== provided.length ||
            !timingSafeEqual(expected, provided)
        ) {
            return null;
        }

        return this.resolveContainedPath(cleanKey);
    }

    async upload(
        buffer: Buffer,
        metadata: {
            key: string;
            contentType: string;
        },
    ): Promise<StoredObject> {
        const cleanKey = this.normalizeKey(metadata.key);
        const filePath = this.resolveContainedPath(cleanKey);
        if (!filePath) {
            throw new Error("Invalid storage key.");
        }

        await fs.mkdir(path.dirname(filePath), { recursive: true });
        await fs.writeFile(filePath, buffer);

        const url = await this.getSignedReadUrl(
            cleanKey,
            DEFAULT_UPLOAD_URL_TTL_SECONDS,
        );

        return {
            key: cleanKey,
            url,
            contentType: metadata.contentType,
            size: buffer.length,
        };
    }

    async getSignedReadUrl(
        key: string,
        expiresInSeconds: number,
    ): Promise<string> {
        const cleanKey = this.normalizeKey(key);
        if (!this.resolveContainedPath(cleanKey)) {
            throw new Error("Invalid storage key.");
        }

        const expires = Math.floor(Date.now() / 1000) + Math.max(1, Math.floor(expiresInSeconds));
        const sig = this.sign(cleanKey, expires);
        const params = new URLSearchParams({
            key: cleanKey,
            expires: String(expires),
            sig,
        });

        return `${this.baseUrl}/uploads/file?${params.toString()}`;
    }

    async delete(key: string): Promise<void> {
        const filePath = this.resolveContainedPath(key);
        if (!filePath) {
            return;
        }

        try {
            await fs.unlink(filePath);
        } catch (error) {
            if (
                typeof error === "object" &&
                error !== null &&
                "code" in error &&
                error.code === "ENOENT"
            ) {
                return;
            }
            throw error;
        }
    }
}
