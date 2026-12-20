// =====================================================
// SPEECH-TO-TEXT (VOICE TYPING) & TEXT-TO-SPEECH (READ AI)
// =====================================================

const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

const SILENCE_AUTO_STOP_MS = 3000;
const INITIAL_NO_SPEECH_TIMEOUT_MS = 15000;
const MAX_RECORDING_MS = 120000;

let recognition = null;
let isListening = false;
let wantListening = false;
let isStoppingRecognition = false;
let speechBaseBeforeVoice = "";
let speechCapturedFinal = "";
let sessionFinalText = "";
let sessionInterimText = "";
let ignoreSpeechResults = false;
let speechRestartTimer = null;
let speechSilenceTimer = null;
let speechInitialTimer = null;
let speechFinalizeTimer = null;
let hasHeardSpeech = false;
let receivedResultThisSession = false;
let fastSilentFailCount = 0;
let recStartTime = 0;
let recognitionLanguage = "en-IN";

// Fallback MediaRecorder + Web Audio Silence Detection (VAD)
let speechFallbackMode = false;
let isRecordingAudio = false;
let isStartingRecorder = false;
let isTranscribingAudio = false;
let mediaRecorder = null;
let mediaStream = null;
let audioChunks = [];
let recorderBaseText = "";
let discardRecordedAudio = false;
let vadAudioContext = null;
let vadInterval = null;
let vadMaxTimer = null;
let vadHasSpoken = false;

function setListeningUI(active, customLabel = null) {
    isListening = active;

    if (speechInputBtn) {
        speechInputBtn.classList.toggle("listening", active);
    }

    if (speechLabel) {
        speechLabel.textContent = customLabel || (active ? "Listening..." : "Voice Type");
    }
}

function joinSpeechSegments(base, addition) {
    const a = String(base || "").trim();
    const b = String(addition || "").trim();
    if (!a) return b;
    if (!b) return a;
    return `${a} ${b}`;
}

function getCombinedVoiceText() {
    const activeSessionText = joinSpeechSegments(sessionFinalText, sessionInterimText);
    return joinSpeechSegments(speechCapturedFinal, activeSessionText);
}

function writeVoiceTextToPrompt(baseText, spokenText) {
    const finalPromptText = joinSpeechSegments(baseText, spokenText);
    if (!prompt || !finalPromptText) {
        return false;
    }

    prompt.textContent = finalPromptText;
    updateCharCount();
    placeCaretAtEnd(prompt);
    prompt.scrollTop = prompt.scrollHeight;
    return true;
}

function clearSpeechTimers() {
    if (speechRestartTimer) {
        clearTimeout(speechRestartTimer);
        speechRestartTimer = null;
    }
    if (speechSilenceTimer) {
        clearTimeout(speechSilenceTimer);
        speechSilenceTimer = null;
    }
    if (speechInitialTimer) {
        clearTimeout(speechInitialTimer);
        speechInitialTimer = null;
    }
    if (speechFinalizeTimer) {
        clearTimeout(speechFinalizeTimer);
        speechFinalizeTimer = null;
    }
}

function flushBufferedVoiceToPrompt() {
    if (!wantListening || isRecordingAudio) {
        return;
    }

    const spokenText = getCombinedVoiceText();
    if (spokenText) {
        writeVoiceTextToPrompt(speechBaseBeforeVoice, spokenText);
    }
}

function getSupportedAudioMimeType() {
    if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
        return "";
    }

    const candidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus"
    ];

    for (const mime of candidates) {
        if (MediaRecorder.isTypeSupported(mime)) {
            return mime;
        }
    }

    return "";
}

function cleanupVadMonitor() {
    if (vadInterval) {
        clearInterval(vadInterval);
        vadInterval = null;
    }
    if (vadMaxTimer) {
        clearTimeout(vadMaxTimer);
        vadMaxTimer = null;
    }
    if (vadAudioContext) {
        try {
            vadAudioContext.close();
        } catch (error) {
            // Ignore close errors
        }
        vadAudioContext = null;
    }
}

function cleanupMediaStream() {
    cleanupVadMonitor();
    if (mediaStream) {
        try {
            mediaStream.getTracks().forEach((track) => track.stop());
        } catch (error) {
            // Ignore track stop errors
        }
        mediaStream = null;
    }
}

async function transcribeAudioBlob(audioBlob, baseText) {
    isTranscribingAudio = true;
    setListeningUI(false, "Writing...");

    if (speechInputBtn) {
        speechInputBtn.disabled = true;
    }

    try {
        const base64Audio = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
                const result = String(reader.result || "");
                const commaIdx = result.indexOf(",");
                if (commaIdx === -1) {
                    reject(new Error("Invalid audio data"));
                } else {
                    resolve(result.slice(commaIdx + 1));
                }
            };
            reader.onerror = () => reject(new Error("Failed to read recorded audio"));
            reader.readAsDataURL(audioBlob);
        });

        const cleanMime = (audioBlob.type || "audio/webm").split(";")[0];

        const { response, data } = await fetchGeminiWithFallback({
            contents: [
                {
                    parts: [
                        {
                            inline_data: {
                                mime_type: cleanMime,
                                data: base64Audio
                            }
                        },
                        {
                            text: `Listen to this audio and transcribe the exact spoken words in ${recognitionLanguage} (or the spoken language). Return ONLY the transcribed plain text with natural punctuation, no quotes, no markdown, and no extra explanation. If there is only silence or no intelligible speech, return an empty string.`
                        }
                    ]
                }
            ]
        });

        if (!response.ok) {
            throw new Error(data?.error?.message || "Transcription failed");
        }

        const transcript = (
            data?.candidates?.[0]?.content?.parts
                ?.map((p) => p.text || "")
                .join("") || ""
        ).trim();

        if (!transcript) {
            showToast("No speech detected. Please speak clearly and try again.");
            return;
        }

        writeVoiceTextToPrompt(baseText, transcript);
        showToast("✅ Voice typed!");
    } catch (error) {
        console.error("Audio transcription error:", error);
        showToast(`Voice transcription error: ${error.message || "Check server connection or GEMINI_API_KEY"}`);
    } finally {
        isTranscribingAudio = false;
        if (speechInputBtn) {
            speechInputBtn.disabled = false;
        }
        setListeningUI(false, "Voice Type");
    }
}

async function setupVadSilenceDetector(stream) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
        return false;
    }

    try {
        vadAudioContext = new AudioCtx();
        if (vadAudioContext.state === "suspended") {
            await vadAudioContext.resume();
        }

        const source = vadAudioContext.createMediaStreamSource(stream);
        const analyser = vadAudioContext.createAnalyser();
        analyser.fftSize = 2048;
        source.connect(analyser);

        const buffer = new Float32Array(analyser.fftSize);
        const startedAt = Date.now();
        let lastSpeechAt = startedAt;
        let noiseFloor = 0.003;
        let calibrationSamples = 0;
        vadHasSpoken = false;

        vadInterval = setInterval(() => {
            if (!isRecordingAudio || !mediaRecorder) {
                cleanupVadMonitor();
                return;
            }

            analyser.getFloatTimeDomainData(buffer);
            let sumSquares = 0;
            for (let i = 0; i < buffer.length; i++) {
                sumSquares += buffer[i] * buffer[i];
            }
            const rms = Math.sqrt(sumSquares / buffer.length);
            const now = Date.now();

            if (calibrationSamples < 5) {
                noiseFloor = (noiseFloor * calibrationSamples + rms) / (calibrationSamples + 1);
                calibrationSamples += 1;
            }

            const threshold = Math.min(0.05, Math.max(0.005, noiseFloor * 2.0));

            if (rms > threshold) {
                if (!vadHasSpoken) {
                    vadHasSpoken = true;
                    setListeningUI(true, "Hearing you...");
                }
                lastSpeechAt = now;
            } else if (vadHasSpoken && now - lastSpeechAt >= SILENCE_AUTO_STOP_MS) {
                stopMediaRecorderVoiceTyping(false);
            } else if (!vadHasSpoken && now - startedAt >= INITIAL_NO_SPEECH_TIMEOUT_MS) {
                stopMediaRecorderVoiceTyping(true);
                showToast("No speech detected. Please speak after tapping Voice Type.");
            }
        }, 80);

        vadMaxTimer = setTimeout(() => {
            if (isRecordingAudio) {
                stopMediaRecorderVoiceTyping(false);
            }
        }, MAX_RECORDING_MS);

        return true;
    } catch (error) {
        console.log("VAD setup skipped:", error);
        cleanupVadMonitor();
        return false;
    }
}

async function startMediaRecorderVoiceTyping() {
    if (isStartingRecorder || isRecordingAudio || isTranscribingAudio) {
        return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const isFileOrigin = window.location.protocol === "file:";
        showToast(
            isFileOrigin
                ? "Mic requires http://localhost or HTTPS (double-clicking file:// blocks mic)."
                : "Microphone API is not available in this browser."
        );
        setListeningUI(false);
        return;
    }

    if (typeof MediaRecorder === "undefined") {
        showToast("Voice recording is not supported in this browser.");
        setListeningUI(false);
        return;
    }

    isStartingRecorder = true;
    recorderBaseText = getPromptText();
    discardRecordedAudio = false;
    vadHasSpoken = false;

    try {
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });

        if (!currentUser) {
            cleanupMediaStream();
            return;
        }

        const mimeType = getSupportedAudioMimeType();
        mediaRecorder = mimeType
            ? new MediaRecorder(mediaStream, { mimeType })
            : new MediaRecorder(mediaStream);

        audioChunks = [];

        mediaRecorder.ondataavailable = (event) => {
            if (event.data && event.data.size > 0) {
                audioChunks.push(event.data);
            }
        };

        mediaRecorder.onstop = () => {
            const chunks = audioChunks;
            const recMime = mediaRecorder?.mimeType || mimeType || "audio/webm";
            const shouldDiscard = discardRecordedAudio;
            const savedBase = recorderBaseText;

            audioChunks = [];
            mediaRecorder = null;
            isRecordingAudio = false;
            cleanupMediaStream();

            if (shouldDiscard) {
                setListeningUI(false, "Voice Type");
                return;
            }

            const blob = new Blob(chunks, { type: recMime });
            if (blob.size < 150) {
                setListeningUI(false, "Voice Type");
                showToast("No speech recorded. Tap Voice Type and speak clearly.");
                return;
            }

            transcribeAudioBlob(blob, savedBase);
        };

        mediaRecorder.onerror = (event) => {
            console.error("MediaRecorder error:", event);
            isRecordingAudio = false;
            mediaRecorder = null;
            cleanupMediaStream();
            setListeningUI(false, "Voice Type");
            showToast("Microphone recording failed.");
        };

        mediaRecorder.start(250);
        isRecordingAudio = true;

        const vadActive = await setupVadSilenceDetector(mediaStream);
        if (vadActive) {
            setListeningUI(true, "Listening...");
            showToast("🎙️ Listening... Speak freely (auto-writes when you finish)");
        } else {
            setListeningUI(true, "Tap to Stop");
            showToast("🎙️ Listening... Speak now, tap mic when done");
        }
    } catch (error) {
        console.error("Mic permission error:", error);
        cleanupMediaStream();
        isRecordingAudio = false;
        mediaRecorder = null;
        setListeningUI(false, "Voice Type");

        if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError") {
            const isFileOrigin = window.location.protocol === "file:";
            showToast(
                isFileOrigin
                    ? "Mic blocked on file:// — run via localhost or HTTPS and allow mic."
                    : "Mic permission denied! Allow Microphone in browser site settings."
            );
        } else if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") {
            showToast("No microphone found. Please connect a mic.");
        } else {
            showToast("Could not access microphone.");
        }
    } finally {
        isStartingRecorder = false;
    }
}

function stopMediaRecorderVoiceTyping(discardTrailing = false) {
    discardRecordedAudio = discardTrailing;
    cleanupVadMonitor();

    if (mediaRecorder && mediaRecorder.state !== "inactive") {
        try {
            mediaRecorder.stop();
        } catch (error) {
            cleanupMediaStream();
            mediaRecorder = null;
            isRecordingAudio = false;
            setListeningUI(false, "Voice Type");
        }
    } else {
        cleanupMediaStream();
        mediaRecorder = null;
        isRecordingAudio = false;
        if (!isTranscribingAudio) {
            setListeningUI(false, "Voice Type");
        }
    }
}

function finalizeAndWritePrompt() {
    clearSpeechTimers();
    isStoppingRecognition = false;
    wantListening = false;
    isListening = false;

    const spokenText = getCombinedVoiceText();

    if (recognition) {
        const activeRec = recognition;
        recognition = null;
        try {
            activeRec.onresult = null;
            activeRec.onend = null;
            activeRec.onerror = null;
            activeRec.onspeechstart = null;
        } catch (error) {
            // Ignore cleanup errors
        }
    }

    setListeningUI(false, "Voice Type");

    if (!ignoreSpeechResults && spokenText) {
        writeVoiceTextToPrompt(speechBaseBeforeVoice, spokenText);
        showToast("✅ Voice typed!");
    } else if (!ignoreSpeechResults) {
        showToast("No speech detected. Please try again.");
    }

    speechCapturedFinal = "";
    sessionFinalText = "";
    sessionInterimText = "";
    hasHeardSpeech = false;
}

function finishSpeechRecognitionAndWrite() {
    if (isStoppingRecognition) {
        return;
    }

    clearSpeechTimers();
    wantListening = false;

    if (recognition) {
        isStoppingRecognition = true;
        setListeningUI(false, "Writing...");

        try {
            recognition.stop();
        } catch (error) {
            finalizeAndWritePrompt();
            return;
        }

        speechFinalizeTimer = setTimeout(() => {
            if (isStoppingRecognition) {
                finalizeAndWritePrompt();
            }
        }, 500);
        return;
    }

    finalizeAndWritePrompt();
}

function stopVoiceTyping(discardTrailing = false) {
    clearSpeechTimers();
    wantListening = false;

    if (isRecordingAudio || mediaRecorder) {
        stopMediaRecorderVoiceTyping(discardTrailing);
        return;
    }

    if (discardTrailing) {
        ignoreSpeechResults = true;
        isStoppingRecognition = false;
        speechCapturedFinal = "";
        sessionFinalText = "";
        sessionInterimText = "";
        hasHeardSpeech = false;

        if (recognition) {
            const activeRec = recognition;
            recognition = null;
            try {
                activeRec.onresult = null;
                activeRec.onend = null;
                activeRec.onerror = null;
                activeRec.onspeechstart = null;
                activeRec.abort();
            } catch (error) {
                // Ignore abort errors
            }
        }

        isListening = false;
        setListeningUI(false, "Voice Type");
        return;
    }

    finishSpeechRecognitionAndWrite();
}

function resetSpeechSilenceTimers() {
    if (speechInitialTimer) {
        clearTimeout(speechInitialTimer);
        speechInitialTimer = null;
    }
    if (speechSilenceTimer) {
        clearTimeout(speechSilenceTimer);
        speechSilenceTimer = null;
    }

    speechSilenceTimer = setTimeout(() => {
        if (wantListening && !isRecordingAudio && !isStoppingRecognition) {
            finishSpeechRecognitionAndWrite();
        }
    }, SILENCE_AUTO_STOP_MS);
}

function startRecognitionSession(isInitialStart = true) {
    if (!SpeechRecognition || speechFallbackMode) {
        startMediaRecorderVoiceTyping();
        return;
    }

    if (speechRestartTimer) {
        clearTimeout(speechRestartTimer);
        speechRestartTimer = null;
    }

    if (recognition) {
        try {
            recognition.onresult = null;
            recognition.onend = null;
            recognition.onerror = null;
            recognition.onspeechstart = null;
            recognition.abort();
        } catch (error) {
            // Ignore cleanup errors
        }
        recognition = null;
    }

    const rec = new SpeechRecognition();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = recognitionLanguage;

    receivedResultThisSession = false;
    sessionFinalText = "";
    sessionInterimText = "";
    recStartTime = Date.now();
    recognition = rec;

    if (isInitialStart) {
        if (speechInitialTimer) {
            clearTimeout(speechInitialTimer);
        }
        speechInitialTimer = setTimeout(() => {
            if (wantListening && !hasHeardSpeech) {
                stopVoiceTyping(true);
                showToast("No speech detected. Tap Voice Type and speak clearly.");
            }
        }, INITIAL_NO_SPEECH_TIMEOUT_MS);
    }

    rec.onstart = () => {
        if (recognition !== rec) return;
        ignoreSpeechResults = false;
        setListeningUI(true, hasHeardSpeech ? "Hearing you..." : "Listening...");
        if (isInitialStart) {
            showToast("🎙️ Listening... Speak freely (auto-writes when you finish)");
        }
    };

    rec.onspeechstart = () => {
        if (recognition !== rec || ignoreSpeechResults) return;
        hasHeardSpeech = true;
        setListeningUI(true, "Hearing you...");
    };

    rec.onresult = (event) => {
        if (recognition !== rec || ignoreSpeechResults) return;

        receivedResultThisSession = true;
        hasHeardSpeech = true;
        fastSilentFailCount = 0;

        if (!isStoppingRecognition) {
            setListeningUI(true, "Hearing you...");
            resetSpeechSilenceTimers();
        }

        const finalParts = [];
        const interimParts = [];

        for (let i = 0; i < event.results.length; i++) {
            const result = event.results[i];
            const transcript = (result[0]?.transcript || "").trim();
            if (!transcript) continue;

            if (result.isFinal) {
                finalParts.push(transcript);
            } else {
                interimParts.push(transcript);
            }
        }

        sessionFinalText = finalParts.join(" ").trim();
        sessionInterimText = interimParts.join(" ").trim();
    };

    rec.onerror = (event) => {
        if (recognition !== rec) return;

        console.log("Speech recognition error:", event.error);

        if (
            event.error === "network" ||
            event.error === "service-not-allowed" ||
            event.error === "language-not-supported"
        ) {
            const captured = getCombinedVoiceText();
            if (captured) {
                writeVoiceTextToPrompt(speechBaseBeforeVoice, captured);
            }

            clearSpeechTimers();
            wantListening = false;
            isStoppingRecognition = false;
            recognition = null;
            speechFallbackMode = true;
            setListeningUI(false, "Voice Type");

            if (!captured) {
                startMediaRecorderVoiceTyping();
            } else {
                showToast("✅ Partial voice typed!");
            }
            return;
        }

        if (event.error === "not-allowed" || event.error === "audio-capture") {
            clearSpeechTimers();
            wantListening = false;
            isStoppingRecognition = false;
            recognition = null;
            setListeningUI(false, "Voice Type");

            if (event.error === "not-allowed") {
                const isFileOrigin = window.location.protocol === "file:";
                showToast(
                    isFileOrigin
                        ? "Mic blocked on file:// — open via localhost or HTTPS and allow mic."
                        : "Mic blocked! Please allow microphone permission in browser."
                );
            } else {
                showToast("Microphone not found. Please check your mic.");
            }
        }
    };

    rec.onend = () => {
        if (recognition !== rec) return;

        const elapsed = Date.now() - recStartTime;
        recognition = null;

        if (!ignoreSpeechResults) {
            const sessionText = joinSpeechSegments(sessionFinalText, sessionInterimText);
            if (sessionText) {
                speechCapturedFinal = joinSpeechSegments(speechCapturedFinal, sessionText);
            }
        }
        sessionFinalText = "";
        sessionInterimText = "";

        if (isStoppingRecognition) {
            finalizeAndWritePrompt();
            return;
        }

        if (wantListening && !ignoreSpeechResults) {
            if (!receivedResultThisSession && elapsed < 600) {
                fastSilentFailCount += 1;
            } else if (receivedResultThisSession) {
                fastSilentFailCount = 0;
            }

            if (fastSilentFailCount >= 2) {
                clearSpeechTimers();
                wantListening = false;
                speechFallbackMode = true;
                setListeningUI(false, "Voice Type");
                startMediaRecorderVoiceTyping();
                return;
            }

            speechRestartTimer = setTimeout(() => {
                if (wantListening) {
                    startRecognitionSession(false);
                }
            }, 120);
            return;
        }

        setListeningUI(false, "Voice Type");
        ignoreSpeechResults = false;
    };

    try {
        rec.start();
    } catch (error) {
        console.log("Speech start error:", error);
        clearSpeechTimers();
        wantListening = false;
        isStoppingRecognition = false;
        recognition = null;
        speechFallbackMode = true;
        setListeningUI(false, "Voice Type");
        startMediaRecorderVoiceTyping();
    }
}

if (speechInputBtn) {
    speechInputBtn.addEventListener("click", () => {
        if (!currentUser || isTranscribingAudio || isStoppingRecognition) {
            return;
        }

        if (isRecordingAudio || wantListening || isListening) {
            stopVoiceTyping(false);
            return;
        }

        stopSpeech();

        if (!SpeechRecognition || speechFallbackMode) {
            startMediaRecorderVoiceTyping();
            return;
        }

        ignoreSpeechResults = false;
        isStoppingRecognition = false;
        hasHeardSpeech = false;
        fastSilentFailCount = 0;
        speechBaseBeforeVoice = getPromptText();
        speechCapturedFinal = "";
        sessionFinalText = "";
        sessionInterimText = "";
        wantListening = true;

        startRecognitionSession(true);
    });
}


// =====================================================
// AUTO LANGUAGE DETECTION & VOICE OUTPUT (TTS)
// =====================================================

function detectLanguage(text) {
    if (/[\u0900-\u097F]/.test(text)) return "hi-IN";
    if (/[\u0980-\u09FF]/.test(text)) return "bn-IN";
    if (/[\u0A00-\u0A7F]/.test(text)) return "pa-IN";
    if (/[\u0A80-\u0AFF]/.test(text)) return "gu-IN";
    if (/[\u0B80-\u0BFF]/.test(text)) return "ta-IN";
    if (/[\u0C00-\u0C7F]/.test(text)) return "te-IN";
    if (/[\u0C80-\u0CFF]/.test(text)) return "kn-IN";
    if (/[\u0D00-\u0D7F]/.test(text)) return "ml-IN";
    if (/[\u0600-\u06FF]/.test(text)) return "ur-IN";
    if (/[\u3040-\u30FF]/.test(text)) return "ja-JP";
    if (/[\uAC00-\uD7AF]/.test(text)) return "ko-KR";
    if (/[\u4E00-\u9FFF]/.test(text)) return "zh-CN";
    if (/[\u0400-\u04FF]/.test(text)) return "ru-RU";
    return "en-IN";
}

let isSpeaking = false;
let currentUtterances = [];
let speechIndex = 0;
let availableVoices = [];

function loadVoices() {
    if ("speechSynthesis" in window) {
        availableVoices = window.speechSynthesis.getVoices();
    }
}

if ("speechSynthesis" in window) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = () => loadVoices();
}

function getBestVoice(language) {
    if (!availableVoices.length) {
        loadVoices();
    }

    let voice = availableVoices.find(
        (v) => v.lang.toLowerCase() === language.toLowerCase()
    );
    if (voice) return voice;

    const baseLanguage = language.split("-")[0].toLowerCase();
    voice = availableVoices.find((v) =>
        v.lang.toLowerCase().startsWith(baseLanguage)
    );
    return voice || null;
}

function stopSpeech() {
    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }

    isSpeaking = false;
    speechIndex = 0;
    currentUtterances = [];

    if (voiceBtn) {
        voiceBtn.classList.remove("speaking");
    }
    if (voiceLabel) {
        voiceLabel.textContent = "Read AI";
    }
}

function speakText(text) {
    if (!text || !text.trim()) {
        return;
    }

    if (!("speechSynthesis" in window)) {
        alert("Text-to-Speech is not supported in this browser.");
        return;
    }

    stopSpeech();

    const cleanText = text
        .replace(/```[\s\S]*?```/g, "")
        .replace(/^#{1,6}\s+/gm, "")
        .replace(/\*\*(.*?)\*\*/g, "$1")
        .replace(/\*(.*?)\*/g, "$1")
        .replace(/`(.*?)`/g, "$1")
        .replace(/^[-*]\s+/gm, "")
        .replace(/^\d+\.\s+/gm, "")
        .replace(/---/g, "")
        .trim();

    let sentences = cleanText.match(/[^.!?।！？]+[.!?।！？]+|[^.!?।！？]+$/g);
    if (!sentences) {
        sentences = [cleanText];
    }

    currentUtterances = sentences;
    speechIndex = 0;
    isSpeaking = true;

    if (voiceBtn) {
        voiceBtn.classList.add("speaking");
    }
    if (voiceLabel) {
        voiceLabel.textContent = "Speaking";
    }

    speakNextSentence();
}

function speakNextSentence() {
    if (!isSpeaking) return;

    if (speechIndex >= currentUtterances.length) {
        stopSpeech();
        return;
    }

    const sentence = currentUtterances[speechIndex].trim();
    if (!sentence) {
        speechIndex++;
        speakNextSentence();
        return;
    }

    const language = detectLanguage(sentence);
    const speech = new SpeechSynthesisUtterance(sentence);
    speech.lang = language;
    speech.rate = 1;
    speech.pitch = 1;
    speech.volume = 1;

    const voice = getBestVoice(language);
    if (voice) {
        speech.voice = voice;
    }

    speech.onend = () => {
        if (!isSpeaking) return;
        speechIndex++;
        speakNextSentence();
    };

    speech.onerror = () => {
        if (!isSpeaking) return;
        speechIndex++;
        speakNextSentence();
    };

    window.speechSynthesis.speak(speech);
}

if (voiceBtn) {
    voiceBtn.addEventListener("click", () => {
        if (!currentUser) return;

        if (isSpeaking) {
            stopSpeech();
            return;
        }

        const aiMessages = document.querySelectorAll(".ai-chat-area");
        if (aiMessages.length === 0) {
            alert("Please get an AI response first.");
            return;
        }

        const lastAI = aiMessages[aiMessages.length - 1];
        const clonedLastAI = lastAI.cloneNode(true);
        clonedLastAI.querySelectorAll(".copy-code-btn").forEach((btn) => btn.remove());
        const textToSpeak = (clonedLastAI.innerText || clonedLastAI.textContent || "").trim();

        if (
            !textToSpeak ||
            textToSpeak.includes("API Error") ||
            textToSpeak.includes("Something went wrong")
        ) {
            alert("AI response is not available right now.");
            return;
        }

        speakText(textToSpeak);
    });
}

if (languageSelect) {
    recognitionLanguage = languageSelect.value || recognitionLanguage;

    languageSelect.addEventListener("change", () => {
        recognitionLanguage = languageSelect.value;

        if (wantListening) {
            const activeText = joinSpeechSegments(sessionFinalText, sessionInterimText);
            if (activeText) {
                speechCapturedFinal = joinSpeechSegments(speechCapturedFinal, activeText);
                sessionFinalText = "";
                sessionInterimText = "";
            }
            startRecognitionSession(false);
        }

        showToast(`Voice typing language: ${recognitionLanguage}`);
    });
}
