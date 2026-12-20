// =====================================================
// SHARED UI, TIME, CLIPBOARD & MARKDOWN HELPERS
// =====================================================

function showToast(message) {
    if (!toastEl) {
        return;
    }

    toastEl.textContent = message;
    toastEl.style.display = "block";

    if (toastTimer) {
        clearTimeout(toastTimer);
    }

    toastTimer = setTimeout(() => {
        toastEl.style.display = "none";
    }, 2600);
}

function applyTheme(theme) {
    const isLight = theme === "light";
    document.body.classList.toggle("light-theme", isLight);

    if (themeIcon) {
        themeIcon.textContent = isLight ? "🌙" : "☀️";
    }
    if (themeText) {
        themeText.textContent = isLight ? "Dark" : "Light";
    }

    const themeMeta = document.getElementById("themeColorMeta");
    if (themeMeta) {
        themeMeta.setAttribute("content", isLight ? "#f6f4ef" : "#0f0f12");
    }

    const hljsDark = document.getElementById("hljsDarkTheme");
    const hljsLight = document.getElementById("hljsLightTheme");
    if (hljsDark) hljsDark.disabled = isLight;
    if (hljsLight) hljsLight.disabled = !isLight;
}

function initTheme() {
    const saved = localStorage.getItem(THEME_KEY) || "dark";
    applyTheme(saved);
}

if (themeToggleBtn) {
    themeToggleBtn.addEventListener("click", () => {
        const nextTheme = document.body.classList.contains("light-theme")
            ? "dark"
            : "light";
        localStorage.setItem(THEME_KEY, nextTheme);
        applyTheme(nextTheme);
        showToast(nextTheme === "light" ? "Light theme enabled." : "Dark theme enabled.");
    });
}

function formatMessageTime(isoString) {
    try {
        const date = isoString ? new Date(isoString) : new Date();
        return date.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit"
        });
    } catch (error) {
        return "";
    }
}

function formatFullTimestamp(isoString) {
    try {
        const date = isoString ? new Date(isoString) : new Date();
        return date.toLocaleString([], {
            year: "numeric",
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit"
        });
    } catch (error) {
        return "";
    }
}

function buildFileTimestamp(isoString) {
    const d = isoString ? new Date(isoString) : new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

async function copyToClipboard(text, triggerBtn = null, defaultLabel = "📋 Copy") {
    const cleanText = String(text || "").trim();
    if (!cleanText) {
        showToast("Nothing to copy.");
        return;
    }

    let copied = false;

    if (navigator.clipboard && window.isSecureContext) {
        try {
            await navigator.clipboard.writeText(cleanText);
            copied = true;
        } catch (error) {
            copied = false;
        }
    }

    if (!copied) {
        try {
            const tempArea = document.createElement("textarea");
            tempArea.value = cleanText;
            tempArea.style.position = "fixed";
            tempArea.style.left = "-9999px";
            document.body.appendChild(tempArea);
            tempArea.select();
            copied = document.execCommand("copy");
            document.body.removeChild(tempArea);
        } catch (error) {
            copied = false;
        }
    }

    if (copied) {
        showToast("Copied to clipboard!");
        if (triggerBtn) {
            triggerBtn.textContent = "✓ Copied";
            triggerBtn.classList.add("copied");
            setTimeout(() => {
                triggerBtn.textContent = defaultLabel;
                triggerBtn.classList.remove("copied");
            }, 1800);
        }
    } else {
        showToast("Unable to copy text.");
    }
}

function escapeHTML(text) {
    return String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function formatAIResponse(text) {
    if (!text) {
        return "";
    }

    try {
        if (typeof marked !== "undefined") {
            const parsed = marked.parse(text);
            if (typeof DOMPurify !== "undefined") {
                return DOMPurify.sanitize(parsed, {
                    USE_PROFILES: { html: true }
                });
            }
            return parsed;
        }
    } catch (error) {
        console.log("Markdown error:", error);
    }

    return escapeHTML(text).replace(/\n/g, "<br>");
}

function getPromptText() {
    if (!prompt) {
        return "";
    }
    return (prompt.innerText || prompt.textContent || "")
        .replace(/\u00a0/g, " ")
        .trim();
}

function isCoarsePointerDevice() {
    try {
        return window.matchMedia("(pointer: coarse)").matches;
    } catch (error) {
        return false;
    }
}

function updateCharCount() {
    if (!charCountEl || !prompt) {
        return;
    }
    const len = getPromptText().length;
    charCountEl.textContent = `${len} char${len === 1 ? "" : "s"}`;
}

function clearPrompt() {
    if (prompt) {
        prompt.innerHTML = "";
    }
    updateCharCount();
}

function placeCaretAtEnd(element) {
    if (!element) {
        return;
    }
    element.focus();

    try {
        const range = document.createRange();
        range.selectNodeContents(element);
        range.collapse(false);

        const selection = window.getSelection();
        if (selection) {
            selection.removeAllRanges();
            selection.addRange(range);
        }
    } catch (error) {
        // Ignore selection errors if element is not visible
    }
}

function createChatBox(html, className) {
    const div = document.createElement("div");
    div.innerHTML = html;
    div.classList.add(className);
    return div;
}
