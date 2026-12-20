// =====================================================
// GEMINI API CLIENT WITH RETRY & MODEL FALLBACK
// =====================================================

function isRetryableGeminiError(status, errMsg = "", errCode = "") {
    if (
        errCode === "MISSING_API_KEY" ||
        errCode === "VALIDATION_ERROR" ||
        errCode === "INVALID_MODEL" ||
        errCode === "INVALID_REQUEST" ||
        errCode === "INVALID_JSON" ||
        errCode === "PAYLOAD_TOO_LARGE" ||
        errCode === "RATE_LIMITED"
    ) {
        return false;
    }
    if ([429, 500, 502, 503, 504, 404].includes(status)) {
        return true;
    }
    const msg = String(errMsg || "").toLowerCase();
    return (
        msg.includes("high demand") ||
        msg.includes("overloaded") ||
        msg.includes("unavailable") ||
        msg.includes("try again") ||
        msg.includes("busy") ||
        msg.includes("rate limit") ||
        msg.includes("resource exhausted") ||
        msg.includes("quota")
    );
}

function sleepWithAbort(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) {
            const abortErr = new Error("Aborted");
            abortErr.name = "AbortError";
            reject(abortErr);
            return;
        }
        const timer = setTimeout(() => {
            if (signal) {
                signal.removeEventListener("abort", onAbort);
            }
            resolve();
        }, ms);
        function onAbort() {
            clearTimeout(timer);
            const abortErr = new Error("Aborted");
            abortErr.name = "AbortError";
            reject(abortErr);
        }
        if (signal) {
            signal.addEventListener("abort", onAbort, { once: true });
        }
    });
}

async function fetchGeminiWithFallback(payload, { signal = null, onStatus = null } = {}) {
    const maxRounds = 2;
    let lastResponse = null;
    let lastData = null;
    let lastModel = GEMINI_MODELS[0];

    for (let round = 0; round < maxRounds; round++) {
        for (let i = 0; i < GEMINI_MODELS.length; i++) {
            if (signal?.aborted) {
                const abortErr = new Error("Aborted");
                abortErr.name = "AbortError";
                throw abortErr;
            }

            const model = GEMINI_MODELS[i];
            lastModel = model;

            if ((round > 0 || i > 0) && typeof onStatus === "function") {
                onStatus(
                    round > 0
                        ? `Retrying (${model})...`
                        : `Model busy, switching to ${model}...`
                );
            }

            const response = await fetch(GEMINI_API_ENDPOINT, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    model,
                    contents: payload?.contents || []
                }),
                signal: signal || undefined
            });

            let data = {};
            try {
                data = await response.json();
            } catch (parseErr) {
                data = {};
            }

            lastResponse = response;
            lastData = data;

            if (response.ok) {
                return { response, data, model };
            }

            const errMsg = data?.error?.message || "";
            const errCode = data?.error?.code || "";
            if (!isRetryableGeminiError(response.status, errMsg, errCode)) {
                return { response, data, model };
            }
        }

        if (round < maxRounds - 1) {
            if (typeof onStatus === "function") {
                onStatus("Servers busy, retrying shortly...");
            }
            await sleepWithAbort(1200, signal);
        }
    }

    return { response: lastResponse, data: lastData, model: lastModel };
}

function buildGeminiContents(historySlice, latestMessageData) {
    const contents = [];

    // Include up to 10 prior valid messages for multi-turn context
    const recent = historySlice.slice(-10);
    recent.forEach((msg) => {
        if (msg.isError) {
            return;
        }
        const parts = [];
        if (msg.text && msg.text.trim()) {
            parts.push({ text: msg.text.trim() });
        }
        if (msg.image && msg.mimeType) {
            parts.push({
                inline_data: {
                    mime_type: msg.mimeType,
                    data: msg.image
                }
            });
        }
        if (parts.length > 0) {
            contents.push({
                role: msg.role === "user" ? "user" : "model",
                parts
            });
        }
    });

    // Ensure the latest user turn is present if not already added
    if (latestMessageData && contents.length === 0) {
        const parts = [];
        if (latestMessageData.data && latestMessageData.data.trim()) {
            parts.push({ text: latestMessageData.data.trim() });
        }
        if (latestMessageData.image) {
            parts.push({
                inline_data: {
                    mime_type: latestMessageData.mimeType,
                    data: latestMessageData.image
                }
            });
        }
        if (parts.length > 0) {
            contents.push({ role: "user", parts });
        }
    }

    return contents;
}
