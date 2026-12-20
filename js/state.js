// =====================================================
// DOM ELEMENTS & SHARED APPLICATION STATE
// =====================================================

// Auth Elements
const loginScreen = document.querySelector("#loginScreen");
const chatApp = document.querySelector("#chatApp");

const authTabs = document.querySelector("#authTabs");
const authSubtitle = document.querySelector("#authSubtitle");
const loginTabBtn = document.querySelector("#loginTabBtn");
const registerTabBtn = document.querySelector("#registerTabBtn");
const loginForm = document.querySelector("#loginForm");
const registerForm = document.querySelector("#registerForm");
const forgotPasswordForm = document.querySelector("#forgotPasswordForm");
const authMessage = document.querySelector("#authMessage");

const loginIdentifier = document.querySelector("#loginIdentifier");
const loginPassword = document.querySelector("#loginPassword");
const rememberMe = document.querySelector("#rememberMe");
const forgotPasswordBtn = document.querySelector("#forgotPasswordBtn");
const backToLoginBtn = document.querySelector("#backToLoginBtn");
const fillDemoBtn = document.querySelector("#fillDemoBtn");

const regName = document.querySelector("#regName");
const regUsername = document.querySelector("#regUsername");
const regEmail = document.querySelector("#regEmail");
const regPassword = document.querySelector("#regPassword");

const forgotIdentifier = document.querySelector("#forgotIdentifier");
const forgotNewPassword = document.querySelector("#forgotNewPassword");
const forgotConfirmPassword = document.querySelector("#forgotConfirmPassword");

// Header & Drawer Elements
const currentUserBadge = document.querySelector("#currentUserBadge");
const themeToggleBtn = document.querySelector("#themeToggleBtn");
const themeIcon = document.querySelector("#themeIcon");
const themeText = document.querySelector("#themeText");
const exportChatBtn = document.querySelector("#exportChatBtn");
const historyBtn = document.querySelector("#historyBtn");
const cleanBtn = document.querySelector("#cleanBtn");
const logoutBtn = document.querySelector("#logoutBtn");
const languageSelect = document.querySelector("#languageSelect");

const historyDrawer = document.querySelector("#historyDrawer");
const historyBackdrop = document.querySelector("#historyBackdrop");
const closeHistoryBtn = document.querySelector("#closeHistoryBtn");
const newChatFromHistoryBtn = document.querySelector("#newChatFromHistoryBtn");
const clearAllHistoryBtn = document.querySelector("#clearAllHistoryBtn");
const historySearchInput = document.querySelector("#historySearchInput");
const historyList = document.querySelector("#historyList");

// Modals & Toast
const toastEl = document.querySelector("#toast");

const downloadModalBackdrop = document.querySelector("#downloadModalBackdrop");
const downloadFormatModal = document.querySelector("#downloadFormatModal");
const downloadModalSubtitle = document.querySelector("#downloadModalSubtitle");
const closeDownloadModalBtn = document.querySelector("#closeDownloadModalBtn");
const cancelDownloadModalBtn = document.querySelector("#cancelDownloadModalBtn");
const downloadFormatOptions = document.querySelectorAll(".download-format-option");

const cancelConfirmBackdrop = document.querySelector("#cancelConfirmBackdrop");
const closeCancelConfirmBtn = document.querySelector("#closeCancelConfirmBtn");
const keepWaitingBtn = document.querySelector("#keepWaitingBtn");
const confirmCancelAndSendBtn = document.querySelector("#confirmCancelAndSendBtn");

// Chat & Prompt Elements
const prompt = document.querySelector("#prompt");
const charCountEl = document.querySelector("#charCount");
const chatContainer = document.querySelector(".chat-container");

const imageBtn = document.querySelector("#image");
const submitBtn = document.querySelector("#submit");
const voiceBtn = document.querySelector("#voice");
const speechInputBtn = document.querySelector("#speechInput");
const voiceLabel = document.querySelector("#voiceLabel");
const speechLabel = document.querySelector("#speechLabel");

const previewContainer = document.querySelector("#imagePreviewContainer");
const selectedImagePreview = document.querySelector("#selectedImagePreview");
const removeImageBtn = document.querySelector("#removeImageBtn");

// Hidden File Input for Image Upload
let imageInput = document.querySelector("#imageInput");
if (!imageInput) {
    imageInput = document.createElement("input");
    imageInput.type = "file";
    imageInput.id = "imageInput";
    imageInput.accept = "image/*";
    imageInput.style.display = "none";
    document.body.appendChild(imageInput);
}

// Runtime App State
let currentUser = null;
let currentChatId = null;
let currentMessages = [];
let toastTimer = null;
let pendingDownloadRequest = null;

let activeAIRequest = null;
let queuedOutgoingAction = null;

// Current Outgoing Message Payload
let user = {
    data: "",
    image: null,
    mimeType: null,
    imageName: null
};
