// =====================================================
// PER-USER CHAT HISTORY MANAGEMENT
// =====================================================

function getHistoryStorageKey() {
    const uname = currentUser?.username || "guest";
    return `${HISTORY_PREFIX}${uname.toLowerCase()}`;
}

function loadHistoryList() {
    if (!currentUser) {
        return [];
    }

    try {
        const raw = localStorage.getItem(getHistoryStorageKey());
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        return [];
    }
}

function saveHistoryList(list) {
    if (!currentUser) {
        return;
    }

    const key = getHistoryStorageKey();

    try {
        localStorage.setItem(key, JSON.stringify(list));
    } catch (error) {
        // Fallback: strip base64 images if localStorage quota is exceeded
        const stripped = list.map((chat) => ({
            ...chat,
            messages: (chat.messages || []).map((msg) => ({
                ...msg,
                image: null,
                mimeType: null
            }))
        }));

        try {
            localStorage.setItem(key, JSON.stringify(stripped));
        } catch (err) {
            console.error("Unable to save history:", err);
        }
    }
}

function saveCurrentConversation() {
    if (!currentUser || currentMessages.length === 0) {
        return;
    }

    if (!currentChatId) {
        currentChatId = `chat_${Date.now()}`;
    }

    const firstUserMsg = currentMessages.find((m) => m.role === "user");
    const rawTitle = firstUserMsg?.text || "Image Prompt";
    const title = rawTitle.length > 42 ? rawTitle.slice(0, 42) + "..." : rawTitle;

    const history = loadHistoryList();
    const existingIndex = history.findIndex((item) => item.id === currentChatId);

    const record = {
        id: currentChatId,
        title: title,
        updatedAt: new Date().toISOString(),
        messages: currentMessages
    };

    if (existingIndex !== -1) {
        history[existingIndex] = record;
    } else {
        history.unshift(record);
    }

    history.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    saveHistoryList(history.slice(0, 50));
    renderHistoryList();
}

function formatHistoryDate(isoString) {
    try {
        const date = new Date(isoString);
        return date.toLocaleString([], {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    } catch (error) {
        return "";
    }
}

function renderHistoryList() {
    if (!historyList) {
        return;
    }

    const allHistory = loadHistoryList();
    const searchQuery = (historySearchInput?.value || "").trim().toLowerCase();

    const history = searchQuery
        ? allHistory.filter((chat) => {
              const titleMatch = (chat.title || "").toLowerCase().includes(searchQuery);
              const msgMatch = (chat.messages || []).some((m) =>
                  (m.text || "").toLowerCase().includes(searchQuery)
              );
              return titleMatch || msgMatch;
          })
        : allHistory;

    if (history.length === 0) {
        historyList.innerHTML = `
            <div class="history-empty">
                ${searchQuery
                    ? "No matching chats found."
                    : "No saved chats yet.<br>Start a conversation and it will appear here automatically."
                }
            </div>
        `;
        return;
    }

    historyList.innerHTML = "";

    history.forEach((chat) => {
        const item = document.createElement("div");
        item.className = "history-item";

        if (chat.id === currentChatId) {
            item.classList.add("active");
        }

        const msgCount = (chat.messages || []).length;

        item.innerHTML = `
            <div class="history-item-info">
                <div class="history-item-title">${escapeHTML(chat.title || "Untitled Chat")}</div>
                <div class="history-item-meta">${formatHistoryDate(chat.updatedAt)} · ${msgCount} msg</div>
            </div>
            <button type="button" class="history-delete-btn" title="Delete chat">🗑️</button>
        `;

        item.addEventListener("click", (event) => {
            if (event.target.closest(".history-delete-btn")) {
                return;
            }
            loadConversationById(chat.id);
        });

        const deleteBtn = item.querySelector(".history-delete-btn");
        deleteBtn.addEventListener("click", (event) => {
            event.stopPropagation();
            deleteHistoryItem(chat.id);
        });

        historyList.appendChild(item);
    });
}

function loadConversationById(chatId) {
    const history = loadHistoryList();
    const target = history.find((item) => item.id === chatId);

    if (!target) {
        return;
    }

    cancelActiveAIRequest(true);
    closeCancelConfirmModal();
    stopSpeech();

    currentChatId = target.id;
    currentMessages = Array.isArray(target.messages) ? [...target.messages] : [];

    chatContainer.innerHTML = "";

    appendWelcomeBubble(target.updatedAt);
    removeQuickPrompts();

    currentMessages.forEach((msg, idx) => {
        if (msg.role === "user") {
            chatContainer.appendChild(renderUserChatBox(msg));
        } else {
            chatContainer.appendChild(renderAIChatBox(msg, { msgIndex: idx }));
        }
    });

    chatContainer.scrollTo({
        top: chatContainer.scrollHeight,
        behavior: "smooth"
    });

    renderHistoryList();
    closeHistoryDrawer();
    showToast("Loaded chat from history.");
}

function deleteHistoryItem(chatId) {
    const history = loadHistoryList().filter((item) => item.id !== chatId);
    saveHistoryList(history);

    if (currentChatId === chatId) {
        resetChatToWelcome(false);
    }

    renderHistoryList();
    showToast("Chat removed from history.");
}

function clearAllHistory() {
    const history = loadHistoryList();

    if (history.length === 0) {
        showToast("History is already empty.");
        return;
    }

    saveHistoryList([]);
    currentChatId = null;
    renderHistoryList();
    showToast("All chat history cleared.");
}

function openHistoryDrawer() {
    renderHistoryList();

    if (historyBackdrop) {
        historyBackdrop.style.display = "block";
    }
    if (historyDrawer) {
        historyDrawer.classList.add("open");
    }
}

function closeHistoryDrawer() {
    if (historyDrawer) {
        historyDrawer.classList.remove("open");
    }
    if (historyBackdrop) {
        historyBackdrop.style.display = "none";
    }
}

if (historySearchInput) {
    historySearchInput.addEventListener("input", renderHistoryList);
}

if (historyBtn) {
    historyBtn.addEventListener("click", () => {
        if (!currentUser) {
            return;
        }
        openHistoryDrawer();
    });
}

if (closeHistoryBtn) {
    closeHistoryBtn.addEventListener("click", closeHistoryDrawer);
}

if (historyBackdrop) {
    historyBackdrop.addEventListener("click", closeHistoryDrawer);
}

if (newChatFromHistoryBtn) {
    newChatFromHistoryBtn.addEventListener("click", () => {
        resetChatToWelcome(true);
        closeHistoryDrawer();
        showToast("Started a new chat.");
        if (prompt) {
            prompt.focus();
        }
    });
}

if (clearAllHistoryBtn) {
    clearAllHistoryBtn.addEventListener("click", clearAllHistory);
}
