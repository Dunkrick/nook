import { env } from "../config/env.js";
import type { ObjectStorage } from "./object-storage.js";
import { S3Storage } from "./s3-storage.js";
import { GoogleCloudStorage } from "./google-cloud-storage.js";
import { LocalStorage } from "./local-storage.js";

export function getObjectStorage(): ObjectStorage {
    if (env.STORAGE_PROVIDER === "s3") {
        if (!env.S3_BUCKET_NAME) {
            throw new Error(
                "S3_BUCKET_NAME is required when STORAGE_PROVIDER is 's3'."
            );
        }
        return new S3Storage();
    }
    if (env.STORAGE_PROVIDER === "gcs") {
        if (!env.GCS_BUCKET_NAME) {
            throw new Error(
                "GCS_BUCKET_NAME is required when STORAGE_PROVIDER is 'gcs'."
            );
        }
        return new GoogleCloudStorage(env.GCS_BUCKET_NAME);
    }
    if (env.STORAGE_PROVIDER === "local") {
        return new LocalStorage();
    }
    throw new Error(`Unsupported STORAGE_PROVIDER: ${env.STORAGE_PROVIDER}`);
}
