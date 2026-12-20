// =====================================================
// AUTHENTICATION: LOGIN, SIGN UP, FORGOT/EDIT PASSWORD
// =====================================================

function getStoredUsers() {
    try {
        const raw = localStorage.getItem(USERS_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        return [];
    }
}

function saveStoredUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function ensureDemoUser() {
    const users = getStoredUsers();
    const hasDemo = users.some((u) => u.username.toLowerCase() === "demo");

    if (!hasDemo) {
        users.push({
            name: "Demo User",
            username: "demo",
            email: "demo@ai.local",
            password: "123456"
        });
        saveStoredUsers(users);
    }
}

function showAuthMessage(text, type = "error") {
    if (!authMessage) return;
    authMessage.textContent = text;
    authMessage.className = `auth-message ${type}`;
    authMessage.style.display = "block";
}

function clearAuthMessage() {
    if (!authMessage) return;
    authMessage.style.display = "none";
    authMessage.textContent = "";
}

function switchAuthTab(mode) {
    clearAuthMessage();

    const isLogin = mode === "login";
    const isRegister = mode === "register";
    const isForgot = mode === "forgot";

    if (authTabs) {
        authTabs.style.display = isForgot ? "none" : "grid";
    }

    if (authSubtitle) {
        authSubtitle.textContent = isForgot
            ? "Forgot your password? Edit and set a new password below"
            : "Sign in to access your AI assistant & chat history";
    }

    if (loginTabBtn) {
        loginTabBtn.classList.toggle("active", isLogin);
        loginTabBtn.setAttribute("aria-selected", String(isLogin));
    }

    if (registerTabBtn) {
        registerTabBtn.classList.toggle("active", isRegister);
        registerTabBtn.setAttribute("aria-selected", String(isRegister));
    }

    if (loginForm) loginForm.style.display = isLogin ? "flex" : "none";
    if (registerForm) registerForm.style.display = isRegister ? "flex" : "none";
    if (forgotPasswordForm) forgotPasswordForm.style.display = isForgot ? "flex" : "none";
}

function getActiveSession() {
    try {
        const localRaw = localStorage.getItem(SESSION_KEY);
        if (localRaw) return JSON.parse(localRaw);

        const sessionRaw = sessionStorage.getItem(SESSION_KEY);
        if (sessionRaw) return JSON.parse(sessionRaw);
    } catch (error) {
        return null;
    }

    return null;
}

function saveSession(userObj, persist) {
    const sessionData = {
        username: userObj.username,
        name: userObj.name,
        email: userObj.email
    };

    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);

    if (persist) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(sessionData));
    } else {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionData));
    }
}

function enterChatApp(userObj) {
    currentUser = userObj;

    if (currentUserBadge) {
        currentUserBadge.textContent = `@${userObj.username}`;
        currentUserBadge.title = userObj.name || userObj.username;
    }

    if (loginScreen) loginScreen.style.display = "none";
    if (chatApp) chatApp.style.display = "flex";

    resetChatToWelcome(false);
    renderHistoryList();

    if (prompt && !isCoarsePointerDevice()) prompt.focus();
    if (typeof checkServerConfig === "function") checkServerConfig();
}

function logoutUser() {
    cancelActiveAIRequest(true);
    closeCancelConfirmModal();
    closeDownloadFormatModal();
    stopSpeech();
    stopVoiceTyping(true);
    closeHistoryDrawer();

    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);

    currentUser = null;
    currentChatId = null;
    currentMessages = [];

    clearPrompt();
    removeSelectedImage();
    resetChatToWelcome(false);

    if (chatApp) chatApp.style.display = "none";
    if (loginScreen) loginScreen.style.display = "flex";

    switchAuthTab("login");

    if (loginPassword) loginPassword.value = "";
    showAuthMessage("You have been logged out.", "success");
}

if (loginTabBtn) {
    loginTabBtn.addEventListener("click", () => switchAuthTab("login"));
}

if (registerTabBtn) {
    registerTabBtn.addEventListener("click", () => switchAuthTab("register"));
}

if (forgotPasswordBtn) {
    forgotPasswordBtn.addEventListener("click", () => {
        switchAuthTab("forgot");
        if (forgotIdentifier && loginIdentifier?.value) {
            forgotIdentifier.value = loginIdentifier.value.trim();
        }
        if (forgotNewPassword) forgotNewPassword.value = "";
        if (forgotConfirmPassword) forgotConfirmPassword.value = "";
        if (forgotIdentifier) forgotIdentifier.focus();
    });
}

if (backToLoginBtn) {
    backToLoginBtn.addEventListener("click", () => switchAuthTab("login"));
}

document.querySelectorAll(".toggle-password").forEach((btn) => {
    btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-target");
        const input = document.getElementById(targetId);
        if (!input) return;
        input.type = input.type === "password" ? "text" : "password";
    });
});

if (fillDemoBtn) {
    fillDemoBtn.addEventListener("click", () => {
        if (loginIdentifier) loginIdentifier.value = "demo";
        if (loginPassword) loginPassword.value = "123456";
        clearAuthMessage();
    });
}

if (loginForm) {
    loginForm.addEventListener("submit", (event) => {
        event.preventDefault();
        clearAuthMessage();

        const identifier = (loginIdentifier?.value || "").trim().toLowerCase();
        const password = loginPassword?.value || "";

        if (!identifier || !password) {
            showAuthMessage("Please enter username/email and password.");
            return;
        }

        const users = getStoredUsers();
        const matched = users.find(
            (u) =>
                (u.username.toLowerCase() === identifier ||
                    u.email.toLowerCase() === identifier) &&
                u.password === password
        );

        if (!matched) {
            showAuthMessage("Invalid username/email or password.");
            return;
        }

        saveSession(matched, Boolean(rememberMe?.checked));
        enterChatApp(matched);
        showToast(`Welcome back, ${matched.name || matched.username}!`);
    });
}

if (registerForm) {
    registerForm.addEventListener("submit", (event) => {
        event.preventDefault();
        clearAuthMessage();

        const name = (regName?.value || "").trim();
        const username = (regUsername?.value || "").trim();
        const email = (regEmail?.value || "").trim().toLowerCase();
        const password = regPassword?.value || "";

        if (!name || !username || !email || password.length < 4) {
            showAuthMessage("Please fill all fields (password min 4 characters).");
            return;
        }

        if (/\s/.test(username)) {
            showAuthMessage("Username cannot contain spaces.");
            return;
        }

        const users = getStoredUsers();
        const exists = users.some(
            (u) =>
                u.username.toLowerCase() === username.toLowerCase() ||
                u.email.toLowerCase() === email
        );

        if (exists) {
            showAuthMessage("Username or email is already registered.");
            return;
        }

        const newUser = { name, username, email, password };
        users.push(newUser);
        saveStoredUsers(users);

        saveSession(newUser, true);
        enterChatApp(newUser);
        showToast("Account created! Welcome to AI Chat.");
    });
}

if (forgotPasswordForm) {
    forgotPasswordForm.addEventListener("submit", (event) => {
        event.preventDefault();
        clearAuthMessage();

        const identifier = (forgotIdentifier?.value || "").trim().toLowerCase();
        const newPassword = forgotNewPassword?.value || "";
        const confirmPassword = forgotConfirmPassword?.value || "";

        if (!identifier) {
            showAuthMessage("Please enter your registered username or email.");
            return;
        }

        if (newPassword.length < 4) {
            showAuthMessage("New password must be at least 4 characters long.");
            return;
        }

        if (newPassword !== confirmPassword) {
            showAuthMessage("New password and confirm password do not match.");
            return;
        }

        const users = getStoredUsers();
        const userIndex = users.findIndex(
            (u) =>
                u.username.toLowerCase() === identifier ||
                u.email.toLowerCase() === identifier
        );

        if (userIndex === -1) {
            showAuthMessage("No account found with that username or email.");
            return;
        }

        users[userIndex].password = newPassword;
        saveStoredUsers(users);

        const updatedIdentifier = users[userIndex].username;
        if (forgotIdentifier) forgotIdentifier.value = "";
        if (forgotNewPassword) forgotNewPassword.value = "";
        if (forgotConfirmPassword) forgotConfirmPassword.value = "";

        switchAuthTab("login");
        if (loginIdentifier) loginIdentifier.value = updatedIdentifier;
        if (loginPassword) loginPassword.value = "";
        showAuthMessage("Password updated! You can now login with your new password.", "success");
    });
}

if (logoutBtn) {
    logoutBtn.addEventListener("click", logoutUser);
}
