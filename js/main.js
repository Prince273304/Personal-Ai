// =====================================================
// KEYBOARD SHORTCUTS & APPLICATION ENTRY POINT
// =====================================================

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        if (cancelConfirmBackdrop && cancelConfirmBackdrop.style.display === "flex") {
            closeCancelConfirmModal();
            return;
        }
        if (downloadModalBackdrop && downloadModalBackdrop.style.display === "flex") {
            closeDownloadFormatModal();
            return;
        }
        closeHistoryDrawer();
    }

    if (!currentUser) {
        return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        resetChatToWelcome(true);
        showToast("Started a new chat.");
        if (prompt) {
            prompt.focus();
        }
    }
});

// Keep app shell fitted above mobile virtual keyboards
function syncAppHeight() {
    const height = window.visualViewport
        ? Math.round(window.visualViewport.height)
        : window.innerHeight;
    if (height > 0) {
        document.documentElement.style.setProperty("--app-height", `${height}px`);
    }
}

if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", syncAppHeight);
    window.visualViewport.addEventListener("scroll", syncAppHeight);
}
window.addEventListener("resize", syncAppHeight);
window.addEventListener("orientationchange", syncAppHeight);

async function checkServerConfig() {
    if (typeof GEMINI_CONFIG_ENDPOINT === "undefined") {
        return;
    }
    try {
        const res = await fetch(GEMINI_CONFIG_ENDPOINT, { cache: "no-store" });
        if (!res.ok) return;
        const cfg = await res.json();
        if (cfg && cfg.geminiConfigured === false && currentUser) {
            showToast("Server GEMINI_API_KEY is not configured yet. Add it to .env or Render.");
        }
    } catch (error) {
        // Ignore if running in an offline/static preview
    }
}

(function initApp() {
    syncAppHeight();
    initTheme();
    ensureDemoUser();
    updateCharCount();

    const activeSession = getActiveSession();

    if (activeSession && activeSession.username) {
        enterChatApp(activeSession);
        checkServerConfig();
    } else {
        if (loginScreen) loginScreen.style.display = "flex";
        if (chatApp) chatApp.style.display = "none";
    }
})();
