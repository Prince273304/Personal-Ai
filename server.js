// =====================================================
// SECURE NODE.JS + EXPRESS BACKEND FOR PERSONAL AI CHAT
// =====================================================
// Serves only public frontend assets and proxies Gemini API
// requests so GEMINI_API_KEY is never exposed to browsers.

const path = require("path");
const fs = require("fs");
const express = require("express");
const dotenv = require("dotenv");

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

const DEFAULT_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite"
];

const MODEL_NAME_REGEX = /^[a-zA-Z0-9._-]+$/;
const MIME_TYPE_REGEX = /^(image|audio)\/[a-zA-Z0-9.+-]+$/;
const BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;

const MAX_TURNS = 30;
const MAX_PARTS_PER_TURN = 20;
const MAX_TEXT_LENGTH = 100000;
const MAX_INLINE_DATA_CHARS = 20 * 1024 * 1024; // ~15 MB decoded binary
const UPSTREAM_TIMEOUT_MS = 60000;

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = Math.max(1, Number(process.env.RATE_LIMIT_MAX) || 60);

const ALLOWED_MODELS = parseAllowedModels(process.env.GEMINI_MODELS);

function parseAllowedModels(raw) {
    if (!raw || typeof raw !== "string") {
        return [...DEFAULT_MODELS];
    }
    const list = raw
        .split(",")
        .map((m) => m.trim())
        .filter((m) => m && MODEL_NAME_REGEX.test(m));
    return list.length > 0 ? list : [...DEFAULT_MODELS];
}

function getGeminiApiKey() {
    const key = String(process.env.GEMINI_API_KEY || "").trim();
    if (
        !key ||
        key === "your_gemini_api_key_here" ||
        key === "YOUR_GEMINI_API_KEY"
    ) {
        return "";
    }
    return key;
}

function sanitizeErrorMessage(message, apiKey = "") {
    let clean = String(message || "Upstream AI request failed.");
    if (apiKey) {
        clean = clean.split(apiKey).join("[REDACTED]");
    }
    return clean.slice(0, 500);
}

// Required behind Render's reverse proxy for accurate client IPs
app.set("trust proxy", 1);
app.disable("x-powered-by");

// Security headers (kept compatible with CDN scripts, PDF export, and mic access)
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "microphone=(self), camera=(self)");
    next();
});

// Parse JSON bodies large enough for image & voice uploads
app.use(express.json({ limit: "25mb" }));

// Handle malformed JSON and oversized request bodies cleanly
app.use((err, req, res, next) => {
    if (!err) {
        return next();
    }
    if (err.type === "entity.too.large") {
        return res.status(413).json({
            error: {
                code: "PAYLOAD_TOO_LARGE",
                message: "Uploaded image or audio is too large. Please use a smaller file (under 10 MB)."
            }
        });
    }
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
        return res.status(400).json({
            error: {
                code: "INVALID_JSON",
                message: "Invalid JSON request body."
            }
        });
    }
    return next(err);
});

// Lightweight in-memory rate limiter for /api/gemini
const rateLimitStore = new Map();
const rateCleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of rateLimitStore.entries()) {
        if (now > entry.resetAt) {
            rateLimitStore.delete(ip);
        }
    }
}, RATE_LIMIT_WINDOW_MS);
if (typeof rateCleanupTimer.unref === "function") {
    rateCleanupTimer.unref();
}

function geminiRateLimiter(req, res, next) {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    let entry = rateLimitStore.get(ip);

    if (!entry || now > entry.resetAt) {
        entry = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
        rateLimitStore.set(ip, entry);
    }

    entry.count += 1;

    res.setHeader("X-RateLimit-Limit", String(RATE_LIMIT_MAX));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, RATE_LIMIT_MAX - entry.count)));

    if (entry.count > RATE_LIMIT_MAX) {
        const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
        res.setHeader("Retry-After", String(retryAfterSec));
        return res.status(429).json({
            error: {
                code: "RATE_LIMITED",
                message: `Too many requests. Please wait ${retryAfterSec} seconds and try again.`
            }
        });
    }

    return next();
}

function validateAndNormalizeContents(rawContents) {
    if (!Array.isArray(rawContents) || rawContents.length === 0) {
        return { error: "Request must include a non-empty 'contents' array." };
    }
    if (rawContents.length > MAX_TURNS) {
        return { error: `Conversation slice exceeds the maximum of ${MAX_TURNS} turns.` };
    }

    const contents = [];

    for (let i = 0; i < rawContents.length; i++) {
        const turn = rawContents[i];
        if (!turn || typeof turn !== "object") {
            return { error: `Invalid conversation turn at index ${i}.` };
        }

        const role = turn.role === undefined ? "user" : turn.role;
        if (role !== "user" && role !== "model") {
            return { error: `Invalid role at turn index ${i}. Allowed roles: 'user', 'model'.` };
        }

        if (!Array.isArray(turn.parts) || turn.parts.length === 0) {
            return { error: `Turn at index ${i} must include a non-empty 'parts' array.` };
        }
        if (turn.parts.length > MAX_PARTS_PER_TURN) {
            return { error: `Turn at index ${i} has too many parts.` };
        }

        const normalizedParts = [];

        for (let j = 0; j < turn.parts.length; j++) {
            const part = turn.parts[j];
            if (!part || typeof part !== "object") {
                return { error: `Invalid part at turn ${i}, part ${j}.` };
            }

            if (part.text !== undefined) {
                if (typeof part.text !== "string") {
                    return { error: `Text part must be a string (turn ${i}, part ${j}).` };
                }
                if (part.text.length > MAX_TEXT_LENGTH) {
                    return { error: `Message text exceeds the maximum length of ${MAX_TEXT_LENGTH} characters.` };
                }
                if (part.text.length > 0) {
                    normalizedParts.push({ text: part.text });
                }
                continue;
            }

            const inline = part.inline_data || part.inlineData;
            if (inline && typeof inline === "object") {
                const mimeType = String(inline.mime_type || inline.mimeType || "").trim();
                const data = String(inline.data || "").replace(/\s+/g, "");

                if (!MIME_TYPE_REGEX.test(mimeType)) {
                    return { error: `Unsupported media MIME type: '${mimeType || "empty"}'. Only image/* and audio/* are allowed.` };
                }
                if (!data) {
                    return { error: `Empty media data at turn ${i}, part ${j}.` };
                }
                if (data.length > MAX_INLINE_DATA_CHARS) {
                    return { error: "Attached image or audio exceeds the maximum supported size." };
                }
                if (!BASE64_REGEX.test(data)) {
                    return { error: `Invalid base64 media payload at turn ${i}, part ${j}.` };
                }

                normalizedParts.push({
                    inline_data: {
                        mime_type: mimeType,
                        data: data
                    }
                });
                continue;
            }

            return { error: `Unsupported part format at turn ${i}, part ${j}.` };
        }

        if (normalizedParts.length > 0) {
            contents.push({ role, parts: normalizedParts });
        }
    }

    if (contents.length === 0) {
        return { error: "Request must contain at least one text, image, or audio message." };
    }

    return { contents };
}

// Health check endpoint (used by Render and local verification)
app.get("/api/health", (req, res) => {
    res.json({
        ok: true,
        status: "healthy",
        geminiConfigured: Boolean(getGeminiApiKey()),
        models: ALLOWED_MODELS,
        uptimeSeconds: Math.round(process.uptime())
    });
});

// Public non-secret runtime config for frontend
app.get("/api/config", (req, res) => {
    res.json({
        geminiConfigured: Boolean(getGeminiApiKey()),
        models: ALLOWED_MODELS
    });
});

// Secure Gemini API proxy endpoint
app.post("/api/gemini", geminiRateLimiter, async (req, res) => {
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
        return res.status(503).json({
            error: {
                code: "MISSING_API_KEY",
                message: "Server GEMINI_API_KEY is not configured. Add GEMINI_API_KEY to your local .env file or Render Environment Variables."
            }
        });
    }

    const body = req.body;
    if (!body || typeof body !== "object") {
        return res.status(400).json({
            error: {
                code: "INVALID_REQUEST",
                message: "Request body must be a JSON object."
            }
        });
    }

    const requestedModel = body.model ? String(body.model).trim() : ALLOWED_MODELS[0];
    if (!MODEL_NAME_REGEX.test(requestedModel) || !ALLOWED_MODELS.includes(requestedModel)) {
        return res.status(400).json({
            error: {
                code: "INVALID_MODEL",
                message: `Model '${requestedModel}' is not allowed. Allowed models: ${ALLOWED_MODELS.join(", ")}.`
            }
        });
    }

    const validation = validateAndNormalizeContents(body.contents);
    if (validation.error) {
        return res.status(400).json({
            error: {
                code: "VALIDATION_ERROR",
                message: validation.error
            }
        });
    }

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(requestedModel)}:generateContent`;

    const upstreamController = new AbortController();
    let timedOut = false;

    const timeoutId = setTimeout(() => {
        timedOut = true;
        upstreamController.abort();
    }, UPSTREAM_TIMEOUT_MS);

    const onClientClose = () => {
        if (!res.writableEnded) {
            upstreamController.abort();
        }
    };
    res.on("close", onClientClose);

    try {
        const upstreamResponse = await fetch(geminiUrl, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-goog-api-key": apiKey
            },
            body: JSON.stringify({ contents: validation.contents }),
            signal: upstreamController.signal
        });

        let data = {};
        const rawText = await upstreamResponse.text();
        if (rawText) {
            try {
                data = JSON.parse(rawText);
            } catch (parseErr) {
                data = {
                    error: {
                        message: upstreamResponse.ok
                            ? "Received invalid JSON response from Gemini API."
                            : `Gemini API returned HTTP ${upstreamResponse.status}.`
                    }
                };
            }
        }

        if (!upstreamResponse.ok) {
            const upstreamMsg = sanitizeErrorMessage(
                data?.error?.message || `Gemini API error (HTTP ${upstreamResponse.status}).`,
                apiKey
            );
            return res.status(upstreamResponse.status).json({
                error: {
                    code: data?.error?.status || "UPSTREAM_ERROR",
                    message: upstreamMsg
                }
            });
        }

        return res.status(200).json(data);
    } catch (error) {
        if (res.writableEnded || res.headersSent) {
            return;
        }
        if (timedOut) {
            return res.status(504).json({
                error: {
                    code: "UPSTREAM_TIMEOUT",
                    message: "Gemini API request timed out. Please try again."
                }
            });
        }
        if (error?.name === "AbortError") {
            return;
        }
        console.error("Gemini proxy error:", sanitizeErrorMessage(error?.message || error, apiKey));
        return res.status(502).json({
            error: {
                code: "UPSTREAM_UNREACHABLE",
                message: "Unable to reach Gemini API from server. Please check server internet connection and try again."
            }
        });
    } finally {
        clearTimeout(timeoutId);
        res.removeListener("close", onClientClose);
    }
});

// Reject unknown API routes with JSON 404
app.all("/api/*", (req, res) => {
    res.status(404).json({
        error: {
            code: "NOT_FOUND",
            message: `API endpoint not found: ${req.method} ${req.path}`
        }
    });
});

// Serve ONLY public frontend directories (never exposes .env, server.js, or package.json)
const staticOptions = {
    dotfiles: "deny",
    index: false,
    maxAge: process.env.NODE_ENV === "production" ? "1h" : 0
};

app.use("/css", express.static(path.join(__dirname, "css"), staticOptions));
app.use("/js", express.static(path.join(__dirname, "js"), staticOptions));
app.use("/public", express.static(path.join(__dirname, "public"), staticOptions));

app.get("/favicon.ico", (req, res) => {
    const faviconPath = path.join(__dirname, "public", "images", "favicon.png");
    if (fs.existsSync(faviconPath)) {
        return res.sendFile(faviconPath);
    }
    return res.status(204).end();
});

app.get(["/", "/index.html"], (req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

// Final 404 for everything else (prevents leaking repo files)
app.use((req, res) => {
    res.status(404).type("text/plain").send("Not Found");
});

// Final error handler
app.use((err, req, res, next) => {
    console.error("Unhandled server error:", sanitizeErrorMessage(err?.message || err, getGeminiApiKey()));
    if (res.headersSent) {
        return next(err);
    }
    return res.status(500).json({
        error: {
            code: "INTERNAL_ERROR",
            message: "Internal server error."
        }
    });
});

if (require.main === module) {
    const server = app.listen(PORT, HOST, () => {
        console.log(`Personal AI Chat server running on http://localhost:${PORT}`);
        console.log(`Health check: http://localhost:${PORT}/api/health`);
        console.log(`Gemini API key configured: ${Boolean(getGeminiApiKey()) ? "YES" : "NO (set GEMINI_API_KEY in .env or Render env vars)"}`);
    });

    const shutdown = (signal) => {
        console.log(`${signal} received. Shutting down server...`);
        server.close(() => {
            process.exit(0);
        });
        setTimeout(() => process.exit(1), 5000).unref();
    };

    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
}

module.exports = { app, validateAndNormalizeContents, parseAllowedModels };
