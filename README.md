# Personal AI Chat

A responsive **Personal AI Chat** web application built with HTML, CSS, JavaScript, and Google's **Gemini API**, backed by a secure **Node.js + Express** server so your `GEMINI_API_KEY` is never exposed to the browser or committed to GitHub.

---

## Features Preserved & Improved

- **AI Text Conversations** — Multi-turn context (up to 10 recent messages), automatic retry & model fallback (`gemini-3.5-flash-lite` -> `gemini-3.1-flash-lite`), cancellation guard with confirmation modal, and one-click Retry / Regenerate.
- **Image Upload & Preview** — Upload images (up to 10 MB) with inline preview, remove button, and multimodal Gemini requests.
- **Voice Typing (Speech-to-Text)** — `SpeechRecognition` / `webkitSpeechRecognition` with `MediaRecorder` + Web Audio silence-detection (VAD) fallback via the secure backend, plus language switcher (`EN-IN`, `HI-IN`, `EN-US`, `ES`, `FR`, `JA`).
- **AI Voice Output (Text-to-Speech)** — Auto language detection across 14 scripts, per-message **Speak** button, and bottom **Read AI** control (excludes `"Copy Code"` button labels).
- **Chat History Drawer** — Per-user saved conversations in `localStorage` (up to 50 chats) with search, load, delete, New Chat, and Clear All.
- **Markdown Formatting & Code Highlighting** — Rendered with **Marked.js**, sanitized with **DOMPurify**, syntax-highlighted with **Highlight.js** (theme-synced dark/light), horizontally scrollable tables on mobile, and one-click **Copy Code** buttons.
- **Loading Animations & Actions** — Animated spinner (`loading.svg`), live retry status messages, **Cancel** button, **Copy** response button, **New / Clean Chat**, and timestamps.
- **Multi-Format Export** — Export single responses or full transcripts as **PDF** (`html2pdf.js` with print fallback), **Markdown (`.md`)**, **Plain Text (`.txt`)**, **HTML (`.html`)**, or **JSON (`.json`)**.
- **Local Accounts & Themes** — Login, Sign Up, Forgot/Reset Password, Remember Me, Demo Account (`demo` / `123456`), Logout, and Dark / Warm-Paper Light themes (including the login screen).
- **Mobile, Tablet & Laptop Responsive** — Dynamic viewport height (`100dvh` + `visualViewport` sync), safe-area insets for notched phones, CSS Grid bubbles (zero overlap on small phones), stacked full-width mobile composer with `16px` inputs (prevents iOS auto-zoom), and an organized two-row header on narrow screens (`<= 600px`).

---

## Project Structure

```text
Personal-Ai/
├── css/
│   ├── auth.css              # Login, Sign Up & Forgot Password styles
│   ├── base.css              # Theme variables, reset, viewport shell & toast
│   ├── chat.css              # CSS Grid chat bubbles, Markdown, tables & code blocks
│   ├── header.css            # Top header bar, language selector & action buttons
│   ├── light-theme.css       # Light theme overrides & responsive breakpoints
│   ├── modals.css            # History drawer, export modal & cancel confirm modal
│   └── prompt.css            # Prompt box, image preview & action buttons
├── js/
│   ├── auth.js               # Local login, sign up, forgot password & demo account
│   ├── chat.js               # Message rendering, highlight.js, tables, images & send
│   ├── config.js             # Public endpoints & model list (NO API keys)
│   ├── export.js             # PDF / MD / TXT / HTML / JSON export modal
│   ├── gemini-api.js         # Backend proxy client with retry & model fallback
│   ├── history.js            # Per-user localStorage chat history
│   ├── main.js               # Keyboard shortcuts, viewport sync & startup
│   ├── speech.js             # Voice Typing (STT + VAD fallback) & Read AI (TTS)
│   ├── state.js              # DOM references & shared state
│   └── utils.js              # Theme toggle, toast, clipboard & DOMPurify Markdown
├── public/
│   └── images/               # ai.png, user.png, favicon.svg, favicon.png, icons
├── .env.example              # Environment variable template (placeholders only)
├── .gitignore                # Excludes node_modules, .env, logs & local archives
├── index.html                # Main HTML layout
├── package.json              # Node.js scripts & dependencies
├── package-lock.json         # Locked dependency tree
├── README.md                 # Project documentation
├── render.yaml               # Render web service blueprint
└── server.js                 # Secure Express server & /api/gemini proxy
```

---

## Local Setup & Installation

### Prerequisites

- **Node.js** `18.0.0` or newer
- A **Google Gemini API Key** from [Google AI Studio](https://aistudio.google.com/app/apikey)

### Steps

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create your local `.env` file:**
   - **Windows (PowerShell):**
     ```powershell
     Copy-Item .env.example .env
     ```
   - **macOS / Linux:**
     ```bash
     cp .env.example .env
     ```

3. **Add your Gemini API key to `.env`:**
   ```env
   GEMINI_API_KEY=your_real_gemini_api_key_here
   PORT=3000
   ```
   *(Never commit `.env` to GitHub — it is already ignored by `.gitignore`.)*

4. **Start the server:**
   ```bash
   npm start
   ```

5. **Open in your browser:**
   ```text
   http://localhost:3000
   ```
   Click **Demo Account** (or create a local account) to start chatting.

### Optional Scripts

- `npm run dev` — Run with Node auto-restart (`node --watch server.js`)
- `npm run check` — Syntax-check `server.js` and every file inside `js/`

---

## Security Architecture

- **No API keys in frontend files** — `js/config.js` contains only public endpoint paths (`/api/gemini`, `/api/config`) and model names.
- **Server-side secret storage** — `server.js` reads `process.env.GEMINI_API_KEY` and sends it to Google's REST endpoint using the `x-goog-api-key` header (not in the URL).
- **Protected file serving** — Express explicitly serves only `/css`, `/js`, `/public`, and `index.html`. Files such as `.env`, `server.js`, `package.json`, and `node_modules` return `404`.
- **Input validation & hardening** — Validates conversation structure, model allowlist, MIME types (`image/*`, `audio/*`), base64 payloads, request size (`25mb` JSON cap), in-memory rate limiting (`60 req/min/IP` by default), request timeouts, security headers, and API key scrubbing from error messages.
- **XSS protection** — Markdown HTML output is sanitized via **DOMPurify** before insertion into the DOM.

> **Note:** Account login/signup/password reset uses **browser `localStorage`** for personal/demo convenience (it is not server-side multi-user authentication). Do not reuse sensitive real passwords.

---

## Backend API Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Server health check for Render (`ok`, `geminiConfigured`, `models`, `uptimeSeconds`) |
| `GET` | `/api/config` | Public non-secret config (`geminiConfigured`, `models`) |
| `POST` | `/api/gemini` | Validates `{ model, contents }` and securely forwards the request to Google Gemini API |

---

## Upload to GitHub

1. Double-check that `.env` and `node_modules/` are **not** staged (`.gitignore` already excludes them).
2. Create a new empty repository on [GitHub](https://github.com/new) (for example, `personal-ai-chat`).
3. Run these commands inside the `Personal-Ai` project folder:
   ```bash
   git init
   git add .
   git status
   git commit -m "Improve responsiveness, add secure Node.js Gemini backend, and prepare for Render"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
4. Confirm on GitHub that `.env.example`, `.gitignore`, `package.json`, `package-lock.json`, `server.js`, `render.yaml`, `index.html`, `css/`, `js/`, and `public/` are present — and `.env` / `node_modules/` are **absent**.

> **Important:** If you previously pushed an older version that contained a hardcoded API key inside `js/config.js`, **revoke that old key immediately** in [Google AI Studio](https://aistudio.google.com/app/apikey) and generate a fresh one.

---

## Deploy on Render

### Option A: Manual Web Service Setup

1. Sign in to [Render](https://dashboard.render.com/) and click **New + -> Web Service**.
2. Connect your GitHub repository containing this project.
3. Configure the service:
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
4. Open **Environment** and add:
   - **Key:** `GEMINI_API_KEY`
   - **Value:** *(your Gemini API key from Google AI Studio)*
   - *(Optional)* `GEMINI_MODELS` (comma-separated, defaults to `gemini-3.5-flash-lite,gemini-3.1-flash-lite`)
   - *(Optional)* `RATE_LIMIT_MAX` (defaults to `60` requests/minute/IP)
5. Click **Create Web Service** and wait for deployment to finish. Render automatically injects `PORT`, which `server.js` reads via `process.env.PORT`.

### Option B: Blueprint Deploy (`render.yaml`)

1. In Render, choose **New + -> Blueprint** and select your GitHub repository.
2. Render reads `render.yaml` automatically and prompts you to enter `GEMINI_API_KEY`.
3. Click **Apply**.

---

## Keyboard Shortcuts

- `Enter` — Send message (IME-safe)
- `Shift + Enter` — Insert a new line
- `Ctrl + K` / `Cmd + K` — Start a new chat
- `Esc` — Close open modal or history drawer

---

## Troubleshooting

- **"Server GEMINI_API_KEY is not configured"**: Ensure `.env` exists locally (with a real key, not the placeholder) or add `GEMINI_API_KEY` in Render -> Environment Variables and restart/redeploy.
- **Voice Typing / Microphone blocked**: Browsers require `http://localhost` or `https://` (Render provides HTTPS automatically).
- **PDF export popup blocked**: Allow popups only if the browser falls back from `html2pdf.js` to the print dialog.
- **Images too large**: Client enforces a 10 MB limit per image before upload; backend caps JSON payloads at 25 MB.
- **External CDN libraries offline**: Markdown (`marked`), sanitization (`DOMPurify`), syntax highlighting (`highlight.js`), and PDF export (`html2pdf.js`) load from CDNs (`jsdelivr` / `cdnjs`). If offline, plain-text fallback rendering and `.md`/`.txt`/`.html`/`.json` exports still work.
