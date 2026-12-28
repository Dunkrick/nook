import { ValidationError } from "../lib/error.js";

const ALLOWED_IMAGE_TYPES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
]);

const MAX_FILE_SIZE = 10 * 1024 * 1024;

function matchesImageSignature(contentType: string, buffer: Buffer): boolean {
    if (contentType === "image/jpeg") {
        return (
            buffer.length >= 3 &&
            buffer[0] === 0xff &&
            buffer[1] === 0xd8 &&
            buffer[2] === 0xff
        );
    }

    if (contentType === "image/png") {
        return (
            buffer.length >= 8 &&
            buffer[0] === 0x89 &&
            buffer[1] === 0x50 &&
            buffer[2] === 0x4e &&
            buffer[3] === 0x47 &&
            buffer[4] === 0x0d &&
            buffer[5] === 0x0a &&
            buffer[6] === 0x1a &&
            buffer[7] === 0x0a
        );
    }

    if (contentType === "image/webp") {
        return (
            buffer.length >= 12 &&
            buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
            buffer.subarray(8, 12).toString("ascii") === "WEBP"
        );
    }

    return false;
}

export function validateImageUpload(file: {
    contentType: string;
    size: number;
    buffer?: Buffer;
}) {
    if (!ALLOWED_IMAGE_TYPES.has(file.contentType)) {
        throw new ValidationError(
            "Only JPEG, PNG, and WebP images are supported."
        );
    }

    if (file.size > MAX_FILE_SIZE) {
        throw new ValidationError(
            "Photo must be 10 MB or smaller."
        );
    }

    if (file.buffer !== undefined && !matchesImageSignature(file.contentType, file.buffer)) {
        throw new ValidationError(
            "File contents do not match the declared image type."
        );
    }
}