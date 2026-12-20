// =====================================================
// PUBLIC APP CONFIGURATION (NO SECRETS IN FRONTEND)
// =====================================================
// The Gemini API key is stored securely on the Node.js server
// as the GEMINI_API_KEY environment variable (.env locally or
// Environment Variables on Render). Never put API keys here.

const GEMINI_API_ENDPOINT = "/api/gemini";
const GEMINI_CONFIG_ENDPOINT = "/api/config";

const GEMINI_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite"
];

// LocalStorage / SessionStorage Keys
const USERS_KEY = "ai_chat_users_v1";
const SESSION_KEY = "ai_chat_session_v1";
const HISTORY_PREFIX = "ai_chat_history_v1_";
const THEME_KEY = "ai_chat_theme_v1";

// Default UI Copy & Quick Suggestions
const WELCOME_MESSAGE = "Hello! How Can I Help You Today?";

const QUICK_PROMPTS = [
    "Summarize a topic in 5 bullet points",
    "Write clean JavaScript code for a todo list",
    "Explain quantum computing in simple words",
    "Help me write a professional email"
];
