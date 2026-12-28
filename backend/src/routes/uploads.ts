import { Router } from "express";
import multer from "multer";

import { authenticate } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rate-limit.js";
import { uploadImage } from "../services/uploads.js";
import { getObjectStorage } from "../storage/storage-factory.js";
import { LocalStorage } from "../storage/local-storage.js";

const router = Router();

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024,
    },
});

const storage = getObjectStorage();

router.get("/file", (req, res) => {
    if (!(storage instanceof LocalStorage)) {
        res.status(404).json({
            success: false,
            error: { message: "Not found." },
        });
        return;
    }

    const { key, expires, sig } = req.query;
    if (
        typeof key !== "string" ||
        typeof expires !== "string" ||
        typeof sig !== "string"
    ) {
        res.status(403).json({
            success: false,
            error: { message: "Invalid or expired image URL." },
        });
        return;
    }

    const filePath = storage.verifySignedReadPath(key, expires, sig);
    if (!filePath) {
        res.status(403).json({
            success: false,
            error: { message: "Invalid or expired image URL." },
        });
        return;
    }

    res.sendFile(filePath, (error) => {
        if (error && !res.headersSent) {
            res.status(404).json({
                success: false,
                error: { message: "Image not found." },
            });
        }
    });
});

const uploadRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 20,
    message: "Too many photo uploads. Wait a moment and try again.",
    keyGenerator: (req) => `user:${req.user?.id ?? req.ip ?? "unknown"}`,
});

router.post(
    "/",
    authenticate,
    uploadRateLimiter,
    upload.single("file"),
    async (req, res, next) => {
        try {
            if (!req.file) {
                res.status(400).json({
                    success: false,
                    error: {
                        message: "No file provided.",
                        code: "FILE_REQUIRED",
                    },
                });
                return;
            }

            const result = await uploadImage(
                {
                    buffer: req.file.buffer,
                    originalName: req.file.originalname,
                    contentType: req.file.mimetype,
                    size: req.file.size,
                },
                storage,
                req.user.id,
            );

            res.status(201).json({
                success: true,
                data: result,
            });
        } catch (error) {
            next(error);
        }
    },
);

export default router;