// =====================================================
// CHAT RENDERING, IMAGE UPLOAD, CANCEL GUARD & SEND
// =====================================================

function buildMessageFooter(msg, options = {}) {
    const { isWelcome = false, msgIndex = -1 } = options;
    const ts = msg.timestamp || new Date().toISOString();

    const footer = document.createElement("div");
    footer.className = "msg-footer";

    const timeSpan = document.createElement("span");
    timeSpan.className = "msg-time";
    timeSpan.title = formatFullTimestamp(ts);
    timeSpan.textContent = `🕒 ${formatMessageTime(ts)}`;

    const actionsDiv = document.createElement("div");
    actionsDiv.className = "msg-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "msg-action-btn copy-msg-btn";
    copyBtn.title = "Copy message";
    copyBtn.textContent = "📋 Copy";
    copyBtn.addEventListener("click", () => {
        const textToCopy = msg.text
            || (msg.image ? `[Image: ${msg.imageName || "uploaded-image"}]` : "");
        copyToClipboard(textToCopy, copyBtn, "📋 Copy");
    });
    actionsDiv.appendChild(copyBtn);

    if (msg.role === "ai") {
        if (!isWelcome && !msg.isError) {
            const downloadBtn = document.createElement("button");
            downloadBtn.type = "button";
            downloadBtn.className = "msg-action-btn download-msg-btn";
            downloadBtn.title = "Download response";
            downloadBtn.textContent = "⬇️ Download";
            downloadBtn.addEventListener("click", () => downloadSingleMessage(msg));
            actionsDiv.appendChild(downloadBtn);
        }

        const speakBtn = document.createElement("button");
        speakBtn.type = "button";
        speakBtn.className = "msg-action-btn speak-msg-btn";
        speakBtn.title = "Listen to this response";
        speakBtn.textContent = "🔊 Speak";
        speakBtn.addEventListener("click", () => {
            if (isSpeaking) {
                stopSpeech();
            } else {
                speakText(msg.text || "");
            }
        });
        actionsDiv.appendChild(speakBtn);

        if (!isWelcome && msgIndex > 0) {
            const regenBtn = document.createElement("button");
            regenBtn.type = "button";
            regenBtn.className = "msg-action-btn regen-msg-btn";
            regenBtn.title = "Regenerate AI response";
            regenBtn.textContent = "🔄 Retry";
            regenBtn.addEventListener("click", () => regenerateFromMessageIndex(msgIndex));
            actionsDiv.appendChild(regenBtn);
        }
    }

    footer.appendChild(timeSpan);
    footer.appendChild(actionsDiv);
    return footer;
}

function enhanceCodeBlocks(containerEl) {
    if (!containerEl) return;

    const preElements = containerEl.querySelectorAll("pre");
    preElements.forEach((pre) => {
        const codeEl = pre.querySelector("code");
        if (codeEl && typeof hljs !== "undefined" && !codeEl.dataset.highlighted) {
            try {
                hljs.highlightElement(codeEl);
            } catch (error) {
                // Keep plain code styling if highlighting fails
            }
        }

        if (pre.parentElement && pre.parentElement.classList.contains("code-block-wrap")) {
            return;
        }

        const wrapper = document.createElement("div");
        wrapper.className = "code-block-wrap";

        const copyCodeBtn = document.createElement("button");
        copyCodeBtn.type = "button";
        copyCodeBtn.className = "copy-code-btn";
        copyCodeBtn.textContent = "Copy Code";
        copyCodeBtn.addEventListener("click", () => {
            const codeText = codeEl
                ? (codeEl.innerText || codeEl.textContent || "")
                : (pre.innerText || pre.textContent || "");
            copyToClipboard(codeText, copyCodeBtn, "Copy Code");
        });

        pre.parentNode.insertBefore(wrapper, pre);
        wrapper.appendChild(copyCodeBtn);
        wrapper.appendChild(pre);
    });

    const tables = containerEl.querySelectorAll("table");
    tables.forEach((table) => {
        if (table.parentElement && table.parentElement.classList.contains("table-scroll-wrap")) {
            return;
        }
        const scrollWrap = document.createElement("div");
        scrollWrap.className = "table-scroll-wrap";
        table.parentNode.insertBefore(scrollWrap, table);
        scrollWrap.appendChild(table);
    });
}

function renderUserChatBox(msg) {
    let imageHTML = "";
    if (msg.image && msg.mimeType) {
        imageHTML = `
            <img
                src="data:${escapeHTML(msg.mimeType)};base64,${msg.image}"
                class="user-uploaded-image"
                alt="Uploaded image"
            >
        `;
    }

    const html = `
        <img
            src="public/images/user.png"
            alt="User"
            class="user-avatar"
            width="40"
            height="40"
            onerror="this.style.display='none';"
        >
        <div class="user-chat-area">
            ${msg.text ? escapeHTML(msg.text).replace(/\n/g, "<br>") : ""}
            ${imageHTML}
        </div>
    `;

    const box = createChatBox(html, "user-chat-box");
    box.appendChild(buildMessageFooter(msg));
    return box;
}

function renderAIChatBox(msg, options = {}) {
    const html = `
        <img
            src="public/images/ai.png"
            alt="AI"
            ${options.isWelcome ? 'id="aiImage"' : ""}
            class="ai-avatar"
            width="40"
            height="40"
            onerror="this.style.display='none';"
        >
        <div class="ai-chat-area">
            ${msg.html || formatAIResponse(msg.text || "")}
        </div>
    `;

    const box = createChatBox(html, "ai-chat-box");
    const area = box.querySelector(".ai-chat-area");
    enhanceCodeBlocks(area);
    box.appendChild(buildMessageFooter(msg, options));
    return box;
}

function removeQuickPrompts() {
    const existing = chatContainer?.querySelector(".quick-prompts");
    if (existing) {
        existing.remove();
    }
}

function appendQuickPrompts() {
    if (!chatContainer) return;

    removeQuickPrompts();

    const wrap = document.createElement("div");
    wrap.className = "quick-prompts";

    QUICK_PROMPTS.forEach((text) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "quick-prompt-chip";
        chip.textContent = text;
        chip.addEventListener("click", () => handleChatResponse(text));
        wrap.appendChild(chip);
    });

    chatContainer.appendChild(wrap);
}

function appendWelcomeBubble(timestampIso = new Date().toISOString()) {
    const welcomeMsg = {
        role: "ai",
        text: WELCOME_MESSAGE,
        html: escapeHTML(WELCOME_MESSAGE),
        timestamp: timestampIso
    };

    chatContainer.appendChild(renderAIChatBox(welcomeMsg, { isWelcome: true }));
}

function resetChatToWelcome(saveFirst = true) {
    cancelActiveAIRequest(true);
    closeCancelConfirmModal();
    stopSpeech();

    if (saveFirst && currentMessages.length > 0) {
        saveCurrentConversation();
    }

    currentChatId = null;
    currentMessages = [];

    if (chatContainer) {
        chatContainer.innerHTML = "";
        appendWelcomeBubble();
        appendQuickPrompts();
    }

    renderHistoryList();
}


// =====================================================
// IMAGE SELECTION & PREVIEW
// =====================================================

if (imageBtn) {
    imageBtn.addEventListener("click", () => {
        if (!currentUser) return;
        imageInput.click();
    });
}

imageInput.addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
        alert("Please select a valid image.");
        imageInput.value = "";
        return;
    }

    const maxImageBytes = 10 * 1024 * 1024; // 10 MB
    if (file.size > maxImageBytes) {
        showToast("Image is too large (max 10 MB). Please choose a smaller image.");
        imageInput.value = "";
        return;
    }

    const reader = new FileReader();

    reader.onload = function () {
        const dataUrl = reader.result;
        user.image = dataUrl.split(",")[1];
        user.mimeType = file.type;
        user.imageName = file.name;

        if (selectedImagePreview) {
            selectedImagePreview.src = dataUrl;
        }
        if (previewContainer) {
            previewContainer.style.display = "flex";
        }
        if (prompt && !isCoarsePointerDevice()) {
            prompt.focus();
        }
    };

    reader.onerror = function () {
        alert("Unable to read the image.");
    };

    reader.readAsDataURL(file);
});

if (removeImageBtn) {
    removeImageBtn.addEventListener("mousedown", (event) => event.preventDefault());
    removeImageBtn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        removeSelectedImage();
    });
}

function removeSelectedImage() {
    user.image = null;
    user.mimeType = null;
    user.imageName = null;

    if (imageInput) imageInput.value = "";
    if (previewContainer) previewContainer.style.display = "none";
    if (selectedImagePreview) selectedImagePreview.src = "";
    if (prompt && currentUser && !isCoarsePointerDevice()) prompt.focus();
}


// =====================================================
// ACTIVE AI REQUEST & CANCELLATION GUARD
// =====================================================

function isAIRequestPending() {
    return Boolean(activeAIRequest && !activeAIRequest.cancelled);
}

function cancelActiveAIRequest(silent = false) {
    if (!activeAIRequest) return;

    const req = activeAIRequest;
    activeAIRequest = null;
    req.cancelled = true;

    if (req.timerId) {
        clearTimeout(req.timerId);
        req.timerId = null;
    }

    try {
        req.controller.abort();
    } catch (error) {
        // Ignore abort errors
    }

    if (!silent && req.aiChatBox && req.aiChatBox.isConnected) {
        const area = req.aiChatBox.querySelector(".ai-chat-area");
        const cancelHtml = `<span class="cancelled-msg">⏹️ Response cancelled.</span>`;
        if (area) {
            area.innerHTML = cancelHtml;
        }

        const cancelRecord = {
            role: "ai",
            text: "Response cancelled.",
            html: cancelHtml,
            isError: true,
            timestamp: new Date().toISOString()
        };

        const msgIndex = currentMessages.push(cancelRecord) - 1;
        req.aiChatBox.appendChild(buildMessageFooter(cancelRecord, { msgIndex }));
        saveCurrentConversation();
        showToast("Previous message cancelled.");
    }
}

function openCancelConfirmModal(action) {
    queuedOutgoingAction = action;
    if (cancelConfirmBackdrop) {
        cancelConfirmBackdrop.style.display = "flex";
    }
}

function closeCancelConfirmModal() {
    queuedOutgoingAction = null;
    if (cancelConfirmBackdrop) {
        cancelConfirmBackdrop.style.display = "none";
    }
}

if (closeCancelConfirmBtn) {
    closeCancelConfirmBtn.addEventListener("click", closeCancelConfirmModal);
}

if (keepWaitingBtn) {
    keepWaitingBtn.addEventListener("click", () => {
        closeCancelConfirmModal();
        if (prompt) prompt.focus();
    });
}

if (cancelConfirmBackdrop) {
    cancelConfirmBackdrop.addEventListener("click", (event) => {
        if (event.target === cancelConfirmBackdrop) {
            closeCancelConfirmModal();
        }
    });
}

if (confirmCancelAndSendBtn) {
    confirmCancelAndSendBtn.addEventListener("click", () => {
        const action = queuedOutgoingAction;
        closeCancelConfirmModal();

        if (isAIRequestPending()) {
            cancelActiveAIRequest(false);
        }

        if (!action) return;

        if (action.type === "message") {
            dispatchChatMessage(action.messageData);
        } else if (action.type === "retry") {
            regenerateFromMessageIndex(action.aiMsgIndex, true);
        }
    });
}


// =====================================================
// SEND & GENERATE AI RESPONSE
// =====================================================

function handleChatResponse(message) {
    if (!currentUser) return;

    stopVoiceTyping(true);
    message = String(message || "").trim();

    if (!message && !user.image) {
        return;
    }

    const messageData = {
        data: message,
        image: user.image,
        mimeType: user.mimeType,
        imageName: user.imageName
    };

    if (isAIRequestPending()) {
        openCancelConfirmModal({
            type: "message",
            messageData
        });
        return;
    }

    dispatchChatMessage(messageData);
}

function dispatchChatMessage(messageData) {
    if (!currentUser || !messageData) return;

    removeQuickPrompts();

    const userMsgRecord = {
        role: "user",
        text: messageData.data,
        image: messageData.image,
        mimeType: messageData.mimeType,
        imageName: messageData.imageName,
        timestamp: new Date().toISOString()
    };

    currentMessages.push(userMsgRecord);
    saveCurrentConversation();

    clearPrompt();
    removeSelectedImage();

    const userChatBox = renderUserChatBox(userMsgRecord);
    chatContainer.appendChild(userChatBox);

    chatContainer.scrollTo({
        top: chatContainer.scrollHeight,
        behavior: "smooth"
    });

    const requestState = {
        controller: new AbortController(),
        timerId: null,
        aiChatBox: null,
        cancelled: false
    };
    activeAIRequest = requestState;

    requestState.timerId = setTimeout(() => {
        requestState.timerId = null;

        if (requestState.cancelled || activeAIRequest !== requestState) {
            return;
        }

        const aiChatBox = appendAILoadingBox(requestState);
        requestState.aiChatBox = aiChatBox;

        generateResponse(aiChatBox, messageData, null, requestState);

        chatContainer.scrollTo({
            top: chatContainer.scrollHeight,
            behavior: "smooth"
        });
    }, 250);
}

function appendAILoadingBox(requestState = null) {
    const aiHTML = `
        <img
            src="public/images/ai.png"
            alt="AI"
            class="ai-avatar"
            width="40"
            height="40"
            onerror="this.style.display='none';"
        >
        <div class="ai-chat-area">
            <div class="ai-loading-row">
                <img
                    src="public/images/loading.svg"
                    alt="Loading..."
                    class="load"
                    width="24"
                    height="24"
                    onerror="this.outerHTML='<span>⏳</span>';"
                >
                <span class="ai-loading-text">Thinking...</span>
                <button type="button" class="cancel-request-btn" title="Cancel this response">
                    ⏹️ Cancel
                </button>
            </div>
        </div>
    `;

    const aiChatBox = createChatBox(aiHTML, "ai-chat-box");
    const cancelBtn = aiChatBox.querySelector(".cancel-request-btn");
    if (cancelBtn) {
        cancelBtn.addEventListener("click", () => {
            if (requestState && activeAIRequest === requestState) {
                cancelActiveAIRequest(false);
            }
        });
    }
    chatContainer.appendChild(aiChatBox);
    return aiChatBox;
}

function regenerateFromMessageIndex(aiMsgIndex, skipPendingCheck = false) {
    if (!skipPendingCheck && isAIRequestPending()) {
        openCancelConfirmModal({
            type: "retry",
            aiMsgIndex
        });
        return;
    }

    let userIdx = -1;
    for (let i = aiMsgIndex - 1; i >= 0; i--) {
        if (currentMessages[i].role === "user") {
            userIdx = i;
            break;
        }
    }

    if (userIdx === -1) {
        showToast("No prompt found to regenerate.");
        return;
    }

    const userMsg = currentMessages[userIdx];
    const messageData = {
        data: userMsg.text || "",
        image: userMsg.image || null,
        mimeType: userMsg.mimeType || null,
        imageName: userMsg.imageName || null
    };

    const requestState = {
        controller: new AbortController(),
        timerId: null,
        aiChatBox: null,
        cancelled: false
    };
    activeAIRequest = requestState;

    const aiChatBox = appendAILoadingBox(requestState);
    requestState.aiChatBox = aiChatBox;

    chatContainer.scrollTo({
        top: chatContainer.scrollHeight,
        behavior: "smooth"
    });

    generateResponse(
        aiChatBox,
        messageData,
        currentMessages.slice(0, userIdx + 1),
        requestState
    );
}

async function generateResponse(aiChatBox, messageData, contextSlice = null, requestState = null) {
    const text = aiChatBox.querySelector(".ai-chat-area");
    const contents = buildGeminiContents(contextSlice || currentMessages, messageData);

    if (contents.length === 0) {
        text.innerHTML = "Please enter a message or select an image.";
        if (requestState && activeAIRequest === requestState) {
            activeAIRequest = null;
        }
        return;
    }

    const loadingTextEl = aiChatBox.querySelector(".ai-loading-text");

    try {
        const { response, data, model } = await fetchGeminiWithFallback(
            { contents: contents },
            {
                signal: requestState?.controller?.signal || null,
                onStatus: (statusMsg) => {
                    if (loadingTextEl && !requestState?.cancelled) {
                        loadingTextEl.textContent = statusMsg;
                    }
                }
            }
        );

        if (requestState?.cancelled) return;

        console.log(`Gemini Response (${model}):`, data);

        if (!response.ok) {
            const errText = data?.error?.message || "AI is busy right now.";
            const errHtml = `
                <div class="api-error">
                    ❌ <strong>API Error</strong>
                    <br><br>
                    ${escapeHTML(errText)}
                </div>
            `;

            text.innerHTML = errHtml;

            const errRecord = {
                role: "ai",
                text: errText,
                html: errHtml,
                isError: true,
                timestamp: new Date().toISOString()
            };

            const msgIndex = currentMessages.push(errRecord) - 1;
            aiChatBox.appendChild(buildMessageFooter(errRecord, { msgIndex }));
            saveCurrentConversation();
            return;
        }

        const apiResponse = data?.candidates?.[0]?.content?.parts
            ?.map((part) => part.text || "")
            .join("");

        if (!apiResponse) {
            const finishReason = data?.candidates?.[0]?.finishReason;
            const emptyMsg = finishReason
                ? `No response received from AI (reason: ${finishReason}).`
                : "No response received from AI.";
            const emptyHtml = `<strong>${escapeHTML(emptyMsg)}</strong>`;
            text.innerHTML = emptyHtml;

            const emptyRecord = {
                role: "ai",
                text: emptyMsg,
                html: emptyHtml,
                isError: true,
                timestamp: new Date().toISOString()
            };
            const msgIndex = currentMessages.push(emptyRecord) - 1;
            aiChatBox.appendChild(buildMessageFooter(emptyRecord, { msgIndex }));
            saveCurrentConversation();
            return;
        }

        const formattedHTML = formatAIResponse(apiResponse);
        text.innerHTML = formattedHTML;
        enhanceCodeBlocks(text);

        const aiRecord = {
            role: "ai",
            text: apiResponse,
            html: formattedHTML,
            timestamp: new Date().toISOString()
        };

        const msgIndex = currentMessages.push(aiRecord) - 1;
        aiChatBox.appendChild(buildMessageFooter(aiRecord, { msgIndex }));
        saveCurrentConversation();
    } catch (error) {
        if (error?.name === "AbortError" || requestState?.cancelled) {
            return;
        }

        console.error("API Error:", error);

        const catchHtml = `
            ❌ <strong>Something went wrong.</strong>
            <br><br>
            Please check your internet connection and server GEMINI_API_KEY configuration.
        `;

        text.innerHTML = catchHtml;

        const catchRecord = {
            role: "ai",
            text: "Something went wrong. Please check your internet connection and server GEMINI_API_KEY configuration.",
            html: catchHtml,
            isError: true,
            timestamp: new Date().toISOString()
        };

        const msgIndex = currentMessages.push(catchRecord) - 1;
        aiChatBox.appendChild(buildMessageFooter(catchRecord, { msgIndex }));
        saveCurrentConversation();
    } finally {
        if (requestState && activeAIRequest === requestState) {
            activeAIRequest = null;
        }

        chatContainer.scrollTo({
            top: chatContainer.scrollHeight,
            behavior: "smooth"
        });
    }
}

if (cleanBtn) {
    cleanBtn.addEventListener("click", () => {
        if (!currentUser) return;

        const hadMessages = currentMessages.length > 0;
        stopVoiceTyping(true);
        resetChatToWelcome(true);
        clearPrompt();
        removeSelectedImage();

        showToast(hadMessages ? "Chat cleaned! Saved to History." : "Chat is already clean.");

        if (prompt) prompt.focus();
    });
}

if (exportChatBtn) {
    exportChatBtn.addEventListener("click", exportFullConversation);
}

if (prompt) {
    prompt.addEventListener("input", () => {
        updateCharCount();
        if (wantListening && !isRecordingAudio) {
            speechBaseBeforeVoice = getPromptText();
        }
    });

    prompt.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            flushBufferedVoiceToPrompt();
            handleChatResponse(getPromptText());
        }
    });
}

if (submitBtn) {
    submitBtn.addEventListener("click", () => {
        flushBufferedVoiceToPrompt();
        handleChatResponse(getPromptText());
    });
}
