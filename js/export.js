// =====================================================
// EXPORT & DOWNLOAD MODAL (PDF, MD, TXT, HTML, JSON)
// =====================================================

function triggerFileDownload(filename, blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stripMarkdownToPlainText(markdownText) {
    return String(markdownText || "")
        .replace(/```[\w-]*\n([\s\S]*?)```/g, "$1")
        .replace(/^#{1,6}\s+/gm, "")
        .replace(/\*\*(.*?)\*\*/g, "$1")
        .replace(/\*(.*?)\*/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
        .replace(/^>\s?/gm, "")
        .trim();
}

function buildExportStyles() {
    return `
        * { box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
            color: #0f172a;
            background: #ffffff;
            margin: 0;
            padding: 28px;
            line-height: 1.65;
        }
        .doc-header {
            border-bottom: 2px solid #e2e8f0;
            padding-bottom: 12px;
            margin-bottom: 20px;
        }
        .doc-header h1 {
            margin: 0 0 6px;
            font-size: 22px;
            color: #1e293b;
        }
        .doc-meta {
            font-size: 12.5px;
            color: #64748b;
        }
        .msg-card {
            margin-bottom: 18px;
            padding: 14px 16px;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            background: #ffffff;
        }
        .msg-card.user {
            background: #eff6ff;
            border-color: #bfdbfe;
        }
        .msg-role {
            font-size: 12px;
            font-weight: 700;
            color: #4f46e5;
            margin-bottom: 8px;
            text-transform: uppercase;
            letter-spacing: 0.4px;
        }
        .msg-card.user .msg-role {
            color: #1d4ed8;
        }
        .msg-body {
            max-width: 100%;
            overflow-wrap: anywhere;
            word-break: break-word;
        }
        .msg-body p, .msg-body li, .msg-body a, .msg-body span {
            overflow-wrap: anywhere;
            word-break: break-word;
        }
        .msg-body table {
            width: 100%;
            max-width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            margin: 10px 0;
        }
        .msg-body th, .msg-body td {
            border: 1px solid #cbd5e1;
            padding: 6px 8px;
            text-align: left;
            overflow-wrap: anywhere;
            word-break: break-word;
            font-size: 13px;
        }
        .msg-body th {
            background: #f1f5f9;
            font-weight: 700;
        }
        .msg-body p { margin: 8px 0; }
        .msg-body h1, .msg-body h2, .msg-body h3 {
            margin: 14px 0 8px;
            color: #0f172a;
        }
        .msg-body ul, .msg-body ol {
            margin: 8px 0 12px 22px;
            padding-left: 12px;
        }
        .msg-body code {
            font-family: Consolas, Monaco, monospace;
            font-size: 13px;
            background: #f1f5f9;
            color: #0f172a;
            padding: 2px 5px;
            border-radius: 4px;
        }
        .msg-body pre {
            background: #f1f5f9;
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            padding: 12px;
            overflow-x: auto;
            white-space: pre-wrap;
            word-break: break-word;
            margin: 10px 0;
        }
        .msg-body pre code {
            background: transparent;
            padding: 0;
        }
        .msg-body blockquote {
            margin: 10px 0;
            padding: 8px 12px;
            border-left: 4px solid #6366f1;
            background: #f8fafc;
        }
        .attached-img {
            max-width: 260px;
            border-radius: 8px;
            margin-top: 8px;
            display: block;
        }
    `;
}

function buildStandaloneHtmlDoc(title, metaLine, bodyHtml) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHTML(title)}</title>
<style>${buildExportStyles()}</style>
</head>
<body>
    <div class="doc-header">
        <h1>${escapeHTML(title)}</h1>
        <div class="doc-meta">${escapeHTML(metaLine)}</div>
    </div>
    ${bodyHtml}
</body>
</html>`;
}

async function exportHtmlAsPdf(filename, title, metaLine, bodyHtml) {
    if (typeof html2pdf !== "undefined") {
        const blocker = document.createElement("div");
        blocker.id = "pdfBusyBlocker";
        blocker.style.cssText =
            "position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,0.78);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;color:#f8fafc;font-size:16px;font-weight:700;";
        blocker.textContent = "📄 Preparing full PDF...";
        document.body.appendChild(blocker);

        const prevHtmlOverflow = document.documentElement.style.overflow;
        const prevHtmlHeight = document.documentElement.style.height;
        const prevBodyOverflow = document.body.style.overflow;
        const prevBodyHeight = document.body.style.height;
        const prevScrollX = window.scrollX;
        const prevScrollY = window.scrollY;

        const pdfRoot = document.createElement("div");
        pdfRoot.style.cssText =
            "width:680px;max-width:680px;box-sizing:border-box;background:#ffffff;color:#0f172a;padding:12px 14px;margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;line-height:1.65;overflow:visible;";
        pdfRoot.innerHTML = `
            <style>
                ${buildExportStyles()}
                .pdf-content-scope {
                    width: 100%;
                    max-width: 100%;
                    box-sizing: border-box;
                    background: #ffffff;
                    color: #0f172a;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
                    line-height: 1.65;
                    overflow-wrap: anywhere;
                }
            </style>
            <div class="pdf-content-scope">
                <div class="doc-header">
                    <h1>${escapeHTML(title)}</h1>
                    <div class="doc-meta">${escapeHTML(metaLine)}</div>
                </div>
                ${bodyHtml}
            </div>
        `;

        try {
            window.scrollTo(0, 0);
            document.documentElement.style.overflow = "visible";
            document.documentElement.style.height = "auto";
            document.body.style.overflow = "visible";
            document.body.style.height = "auto";

            const opt = {
                margin: [10, 10, 10, 10],
                filename: filename,
                image: { type: "jpeg", quality: 0.96 },
                html2canvas: {
                    scale: 2,
                    useCORS: true,
                    backgroundColor: "#ffffff",
                    scrollX: 0,
                    scrollY: 0,
                    x: 0,
                    y: 0,
                    onclone: (clonedDoc) => {
                        clonedDoc.documentElement.style.overflow = "visible";
                        clonedDoc.documentElement.style.height = "auto";
                        clonedDoc.body.style.overflow = "visible";
                        clonedDoc.body.style.height = "auto";
                        clonedDoc.body.style.background = "#ffffff";
                        clonedDoc.body.style.margin = "0";
                        clonedDoc.body.style.padding = "0";

                        [
                            "#loginScreen",
                            "#chatApp",
                            "#toast",
                            "#downloadModalBackdrop",
                            "#cancelConfirmBackdrop",
                            "#pdfBusyBlocker"
                        ].forEach((sel) => {
                            const el = clonedDoc.querySelector(sel);
                            if (el) {
                                el.style.display = "none";
                            }
                        });
                    }
                },
                jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
                pagebreak: { mode: ["css", "legacy"] }
            };

            const worker = html2pdf().set(opt).from(pdfRoot);
            await worker.toContainer();

            const overlay = document.querySelector(".html2pdf__overlay");
            const container = document.querySelector(".html2pdf__container");

            if (overlay) {
                overlay.style.position = "absolute";
                overlay.style.top = "0";
                overlay.style.left = "0";
                overlay.style.right = "auto";
                overlay.style.bottom = "auto";
                overlay.style.width = "700px";
                overlay.style.height = "auto";
                overlay.style.overflow = "visible";
                overlay.style.opacity = "1";
                overlay.style.background = "#ffffff";
                overlay.style.zIndex = "99990";
            }

            if (container) {
                container.style.position = "static";
                container.style.left = "0";
                container.style.right = "auto";
                container.style.top = "0";
                container.style.margin = "0";
                container.style.width = "680px";
                container.style.maxWidth = "680px";
                container.style.height = "auto";
                container.style.overflow = "visible";
                container.style.background = "#ffffff";

                const totalHeight = Math.max(container.scrollHeight, pdfRoot.scrollHeight, 100);
                let chosenScale = 2;
                if (totalHeight > 10000) {
                    chosenScale = 1.2;
                } else if (totalHeight > 6000) {
                    chosenScale = 1.5;
                }
                await worker.set({
                    html2canvas: {
                        ...opt.html2canvas,
                        scale: chosenScale,
                        width: 680,
                        height: totalHeight,
                        windowWidth: 700,
                        windowHeight: totalHeight
                    }
                });
            }

            await new Promise((resolve) => requestAnimationFrame(resolve));
            await worker.toCanvas().toPdf().save();
            showToast("✅ Full PDF downloaded!");
            return;
        } catch (error) {
            console.error("html2pdf error:", error);
        } finally {
            document.documentElement.style.overflow = prevHtmlOverflow;
            document.documentElement.style.height = prevHtmlHeight;
            document.body.style.overflow = prevBodyOverflow;
            document.body.style.height = prevBodyHeight;
            window.scrollTo(prevScrollX, prevScrollY);

            document.querySelectorAll(".html2pdf__overlay").forEach((el) => el.remove());
            if (blocker.parentNode) {
                blocker.parentNode.removeChild(blocker);
            }
        }
    }

    const printWin = window.open("", "_blank", "width=850,height=700");
    if (!printWin) {
        showToast("Popup blocked! Please allow popups or choose another format.");
        return;
    }

    printWin.document.open();
    printWin.document.write(buildStandaloneHtmlDoc(title, metaLine, bodyHtml));
    printWin.document.close();
    printWin.focus();
    setTimeout(() => printWin.print(), 300);
    showToast("Print dialog opened — choose 'Save as PDF'.");
}

function buildMessageExportBodyHtml(msg) {
    const ts = msg.timestamp || new Date().toISOString();
    const who = msg.role === "user"
        ? `@${currentUser?.username || "user"}`
        : "AI Assistant";
    const cardClass = msg.role === "user" ? "msg-card user" : "msg-card ai";
    const renderedBody = msg.role === "ai"
        ? formatAIResponse(msg.text || "")
        : `<p>${escapeHTML(msg.text || "").replace(/\n/g, "<br>")}</p>`;
    const imgHtml = msg.image && msg.mimeType
        ? `<img class="attached-img" src="data:${escapeHTML(msg.mimeType)};base64,${msg.image}" alt="Attached image">`
        : "";

    return `
        <div class="${cardClass}">
            <div class="msg-role">${escapeHTML(who)} · ${escapeHTML(formatFullTimestamp(ts))}</div>
            <div class="msg-body">
                ${renderedBody}
                ${imgHtml}
            </div>
        </div>
    `;
}

function openDownloadFormatModal(request) {
    if (!request) {
        return;
    }

    if (request.type === "single") {
        const msg = request.msg;
        if (msg.role === "user" && !msg.text && msg.image && msg.mimeType) {
            const ts = msg.timestamp || new Date().toISOString();
            const fileStamp = buildFileTimestamp(ts);
            try {
                const byteChars = atob(msg.image);
                const byteNumbers = new Array(byteChars.length);
                for (let i = 0; i < byteChars.length; i++) {
                    byteNumbers[i] = byteChars.charCodeAt(i);
                }
                const ext = (msg.mimeType.split("/")[1] || "png").replace(/[^a-z0-9]/gi, "");
                const blob = new Blob([new Uint8Array(byteNumbers)], { type: msg.mimeType });
                triggerFileDownload(`image-${fileStamp}.${ext}`, blob);
                showToast("Image downloaded!");
                return;
            } catch (error) {
                showToast("Could not download image.");
                return;
            }
        }
    }

    pendingDownloadRequest = request;

    if (downloadModalSubtitle) {
        if (request.type === "full") {
            downloadModalSubtitle.textContent =
                `Full conversation (${currentMessages.length} message${currentMessages.length === 1 ? "" : "s"})`;
        } else {
            downloadModalSubtitle.textContent = request.msg.role === "ai"
                ? "Save AI response in your preferred format"
                : "Save your message in your preferred format";
        }
    }

    if (downloadModalBackdrop) {
        downloadModalBackdrop.style.display = "flex";
    }
}

function closeDownloadFormatModal() {
    pendingDownloadRequest = null;
    if (downloadModalBackdrop) {
        downloadModalBackdrop.style.display = "none";
    }
}

async function executeFormattedDownload(request, format) {
    if (!request) {
        return;
    }

    const fmt = String(format || "pdf").toLowerCase();

    if (request.type === "single") {
        const msg = request.msg;
        const ts = msg.timestamp || new Date().toISOString();
        const fileStamp = buildFileTimestamp(ts);
        const prefix = msg.role === "ai" ? "ai-response" : "user-message";
        const senderLabel = msg.role === "user"
            ? (currentUser?.name || currentUser?.username || "User")
            : "AI Assistant";
        const bodyText = msg.text || "";
        const extraImageNote = msg.image
            ? `\n\n[Attached Image: ${msg.imageName || "uploaded-image"}]`
            : "";

        if (fmt === "pdf") {
            const title = msg.role === "ai" ? "AI Response" : "User Message";
            const metaLine = `Sender: ${senderLabel} · Time: ${formatFullTimestamp(ts)}`;
            await exportHtmlAsPdf(
                `${prefix}-${fileStamp}.pdf`,
                title,
                metaLine,
                buildMessageExportBodyHtml(msg)
            );
            return;
        }

        if (fmt === "md") {
            const content = msg.role === "ai"
                ? `# AI Response\n_Time: ${formatFullTimestamp(ts)}_\n\n${bodyText}${extraImageNote}\n`
                : `# User Message\n- **Sender:** ${senderLabel}\n- **Time:** ${formatFullTimestamp(ts)}\n\n${bodyText}${extraImageNote}\n`;
            triggerFileDownload(
                `${prefix}-${fileStamp}.md`,
                new Blob([content], { type: "text/markdown;charset=utf-8" })
            );
            showToast("✅ Markdown downloaded!");
            return;
        }

        if (fmt === "txt") {
            const plain = stripMarkdownToPlainText(bodyText);
            const content = `Sender: ${senderLabel}\nTime: ${formatFullTimestamp(ts)}\n\n${plain}${extraImageNote}\n`;
            triggerFileDownload(
                `${prefix}-${fileStamp}.txt`,
                new Blob([content], { type: "text/plain;charset=utf-8" })
            );
            showToast("✅ Text file downloaded!");
            return;
        }

        if (fmt === "html") {
            const title = msg.role === "ai" ? "AI Response" : "User Message";
            const metaLine = `Sender: ${senderLabel} · Time: ${formatFullTimestamp(ts)}`;
            const htmlDoc = buildStandaloneHtmlDoc(
                title,
                metaLine,
                buildMessageExportBodyHtml(msg)
            );
            triggerFileDownload(
                `${prefix}-${fileStamp}.html`,
                new Blob([htmlDoc], { type: "text/html;charset=utf-8" })
            );
            showToast("✅ HTML downloaded!");
            return;
        }

        if (fmt === "json") {
            const payload = {
                type: "single_message",
                exportedAt: new Date().toISOString(),
                sender: senderLabel,
                role: msg.role,
                timestamp: ts,
                text: bodyText,
                imageName: msg.imageName || null
            };
            triggerFileDownload(
                `${prefix}-${fileStamp}.json`,
                new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" })
            );
            showToast("✅ JSON downloaded!");
            return;
        }
    }

    if (request.type === "full") {
        if (!currentUser || currentMessages.length === 0) {
            showToast("No messages to export yet.");
            return;
        }

        const fileStamp = buildFileTimestamp();
        const exportedAt = formatFullTimestamp(new Date().toISOString());

        if (fmt === "pdf") {
            const bodyHtml = currentMessages.map(buildMessageExportBodyHtml).join("\n");
            await exportHtmlAsPdf(
                `ai-chat-${fileStamp}.pdf`,
                "Personal AI Chat Transcript",
                `User: @${currentUser.username} · Exported: ${exportedAt}`,
                bodyHtml
            );
            return;
        }

        if (fmt === "md") {
            const lines = [
                `# Personal AI Chat Transcript`,
                `- **User:** @${currentUser.username}`,
                `- **Exported:** ${exportedAt}`,
                ``,
                `---`,
                ``
            ];
            currentMessages.forEach((msg) => {
                const who = msg.role === "user" ? `@${currentUser.username}` : "AI";
                const when = formatFullTimestamp(msg.timestamp);
                lines.push(`### ${who} · ${when}`);
                if (msg.text) lines.push(msg.text);
                if (msg.image) lines.push(`_[Attached Image: ${msg.imageName || "image"}]_`);
                lines.push("");
            });
            triggerFileDownload(
                `ai-chat-${fileStamp}.md`,
                new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" })
            );
            showToast("✅ Markdown exported!");
            return;
        }

        if (fmt === "txt") {
            const lines = [
                `Personal AI Chat Transcript`,
                `User: @${currentUser.username}`,
                `Exported: ${exportedAt}`,
                `========================================`,
                ``
            ];
            currentMessages.forEach((msg) => {
                const who = msg.role === "user" ? `@${currentUser.username}` : "AI";
                const when = formatFullTimestamp(msg.timestamp);
                lines.push(`[${who} | ${when}]`);
                if (msg.text) lines.push(stripMarkdownToPlainText(msg.text));
                if (msg.image) lines.push(`[Attached Image: ${msg.imageName || "image"}]`);
                lines.push("");
            });
            triggerFileDownload(
                `ai-chat-${fileStamp}.txt`,
                new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" })
            );
            showToast("✅ Text chat exported!");
            return;
        }

        if (fmt === "html") {
            const bodyHtml = currentMessages.map(buildMessageExportBodyHtml).join("\n");
            const htmlDoc = buildStandaloneHtmlDoc(
                "Personal AI Chat Transcript",
                `User: @${currentUser.username} · Exported: ${exportedAt}`,
                bodyHtml
            );
            triggerFileDownload(
                `ai-chat-${fileStamp}.html`,
                new Blob([htmlDoc], { type: "text/html;charset=utf-8" })
            );
            showToast("✅ HTML chat exported!");
            return;
        }

        if (fmt === "json") {
            const payload = {
                type: "conversation_transcript",
                user: currentUser.username,
                exportedAt: new Date().toISOString(),
                messageCount: currentMessages.length,
                messages: currentMessages.map((msg) => ({
                    role: msg.role,
                    timestamp: msg.timestamp || null,
                    text: msg.text || "",
                    imageName: msg.imageName || null
                }))
            };
            triggerFileDownload(
                `ai-chat-${fileStamp}.json`,
                new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" })
            );
            showToast("✅ JSON chat exported!");
        }
    }
}

if (closeDownloadModalBtn) {
    closeDownloadModalBtn.addEventListener("click", closeDownloadFormatModal);
}

if (cancelDownloadModalBtn) {
    cancelDownloadModalBtn.addEventListener("click", closeDownloadFormatModal);
}

if (downloadModalBackdrop) {
    downloadModalBackdrop.addEventListener("click", (event) => {
        if (event.target === downloadModalBackdrop) {
            closeDownloadFormatModal();
        }
    });
}

downloadFormatOptions.forEach((btn) => {
    btn.addEventListener("click", () => {
        const format = btn.getAttribute("data-format");
        const req = pendingDownloadRequest;
        closeDownloadFormatModal();
        if (req && format) {
            executeFormattedDownload(req, format);
        }
    });
});

function downloadSingleMessage(msg) {
    openDownloadFormatModal({ type: "single", msg });
}

function exportFullConversation() {
    if (!currentUser) {
        return;
    }

    if (currentMessages.length === 0) {
        showToast("No messages to export yet.");
        return;
    }

    openDownloadFormatModal({ type: "full" });
}
