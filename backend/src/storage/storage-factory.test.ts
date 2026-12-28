import { describe, expect, it, vi } from "vitest";
import { env } from "../config/env.js";
import { getObjectStorage } from "./storage-factory.js";
import { LocalStorage } from "./local-storage.js";
import { S3Storage } from "./s3-storage.js";

vi.mock("@google-cloud/storage", () => ({
    Storage: class MockStorage {
        bucket() {
            return { file: () => ({ save: vi.fn(), getSignedUrl: vi.fn(), delete: vi.fn() }) };
        }
    },
}));

describe("getObjectStorage", () => {
    it("throws when STORAGE_PROVIDER is s3 without S3_BUCKET_NAME", () => {
        const prevProvider = env.STORAGE_PROVIDER;
        const prevBucket = env.S3_BUCKET_NAME;
        env.STORAGE_PROVIDER = "s3";
        env.S3_BUCKET_NAME = "";
        try {
            expect(() => getObjectStorage()).toThrow("S3_BUCKET_NAME is required");
        } finally {
            env.STORAGE_PROVIDER = prevProvider;
            env.S3_BUCKET_NAME = prevBucket;
        }
    });

    it("throws when STORAGE_PROVIDER is gcs without GCS_BUCKET_NAME", () => {
        const prevProvider = env.STORAGE_PROVIDER;
        const prevBucket = env.GCS_BUCKET_NAME;
        env.STORAGE_PROVIDER = "gcs";
        env.GCS_BUCKET_NAME = "";
        try {
            expect(() => getObjectStorage()).toThrow("GCS_BUCKET_NAME is required");
        } finally {
            env.STORAGE_PROVIDER = prevProvider;
            env.GCS_BUCKET_NAME = prevBucket;
        }
    });

    it("returns S3Storage when configured with bucket", () => {
        const prevProvider = env.STORAGE_PROVIDER;
        const prevBucket = env.S3_BUCKET_NAME;
        env.STORAGE_PROVIDER = "s3";
        env.S3_BUCKET_NAME = "bucket";
        try {
            expect(getObjectStorage()).toBeInstanceOf(S3Storage);
        } finally {
            env.STORAGE_PROVIDER = prevProvider;
            env.S3_BUCKET_NAME = prevBucket;
        }
    });

    it("returns LocalStorage when STORAGE_PROVIDER is local", () => {
        const prevProvider = env.STORAGE_PROVIDER;
        env.STORAGE_PROVIDER = "local";
        try {
            expect(getObjectStorage()).toBeInstanceOf(LocalStorage);
        } finally {
            env.STORAGE_PROVIDER = prevProvider;
        }
    });
});
