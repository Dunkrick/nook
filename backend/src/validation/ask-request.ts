import { ValidationError } from "../lib/error.js";

export type AskMode = "ask" | "challenge";

export interface ParsedAskRequest {
    question: string;
    mode: AskMode;
    artifactIds?: number[];
}

export function parseAskQuestion(body: unknown): string {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        throw new ValidationError("Question must be a non-empty string.");
    }

    const question = (body as Record<string, unknown>).question;
    if (typeof question !== "string" || question.trim().length === 0) {
        throw new ValidationError("Question must be a non-empty string.");
    }

    const trimmed = question.trim();
    if (trimmed.length > 300) {
        throw new ValidationError("Question must be 300 characters or fewer.");
    }

    return trimmed;
}

export function parseAskRequest(body: unknown): ParsedAskRequest {
    const question = parseAskQuestion(body);
    const record = body as Record<string, unknown>;

    let mode: AskMode = "ask";
    if (record.mode !== undefined) {
        if (record.mode !== "ask" && record.mode !== "challenge") {
            throw new ValidationError("Mode must be 'ask' or 'challenge'.");
        }
        mode = record.mode;
    }

    let artifactIds: number[] | undefined;
    if (record.artifactIds !== undefined) {
        if (!Array.isArray(record.artifactIds) || record.artifactIds.length > 50) {
            throw new ValidationError("artifactIds must be an array of up to 50 positive integers.");
        }
        const uniqueIds = new Set<number>();
        for (const item of record.artifactIds) {
            if (typeof item !== "number" || !Number.isInteger(item) || item <= 0) {
                throw new ValidationError("artifactIds must contain only positive integers.");
            }
            uniqueIds.add(item);
        }
        if (uniqueIds.size > 0) {
            artifactIds = [...uniqueIds];
        }
    }

    return { question, mode, artifactIds };
}
