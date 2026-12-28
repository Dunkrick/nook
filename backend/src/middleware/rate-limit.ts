import type { NextFunction, Request, RequestHandler, Response } from "express";

export interface RateLimitOptions {
    windowMs: number;
    max: number;
    message?: string;
    keyGenerator?: (req: Request) => string;
}

interface Bucket {
    count: number;
    resetAt: number;
}

export function createRateLimiter(options: RateLimitOptions): RequestHandler {
    const buckets = new Map<string, Bucket>();
    const message = options.message ?? "Too many requests. Please try again shortly.";
    const getKey = options.keyGenerator ?? ((req: Request) => req.ip || "unknown");

    function prune(now: number) {
        if (buckets.size < 1000) return;
        for (const [key, bucket] of buckets) {
            if (bucket.resetAt <= now) {
                buckets.delete(key);
            }
        }
    }

    return (req: Request, res: Response, next: NextFunction) => {
        const now = Date.now();
        prune(now);

        const key = getKey(req);
        const existing = buckets.get(key);

        if (!existing || existing.resetAt <= now) {
            buckets.set(key, { count: 1, resetAt: now + options.windowMs });
            next();
            return;
        }

        existing.count += 1;
        if (existing.count > options.max) {
            const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
            res.setHeader("Retry-After", String(retryAfterSeconds));
            res.status(429).json({
                success: false,
                error: { message },
            });
            return;
        }

        next();
    };
}
