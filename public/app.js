"use strict";

/**
 * Nexus AI frontend (v0.3.0).
 * History lives in this browser's localStorage only (never keys/tokens).
 * BYOK secrets the user types (provider key, OpenClaw gateway token + URL,
 * Metricool token/ids) are sent per request only and never stored. The
 * per-user Telegram bot token + provider key are sent once on Connect and
 * encrypted server-side. Workflow runs reuse the Advanced provider/BYOK
 * fields per run only. Telegram/webhook/image actions
 * always ask for explicit confirmation first.
 */

const AGENT_NAMES = {
  research: "Research Agent",
  chat: "AI Chat",
  automation: "Automation",
  coding: "Coding Agent",
};

const STORAGE_KEY = "nexus-ai-history-v1";

const LANGUAGES = [
  { code: "darija", english: "Algerian Darija", native: "الدارجة" },
  { code: "ar", english: "Arabic", native: "العربية" },
  { code: "zgh", english: "Tamazight", native: "ⵜⴰⵎⴰⵣⵉⵖⵜ" },
  { code: "fr", english: "French", native: "Français" },
  { code: "en", english: "English", native: "English" },
  { code: "es", english: "Spanish", native: "Español" },
  { code: "pt", english: "Portuguese", native: "Português" },
  { code: "de", english: "German", native: "Deutsch" },
  { code: "it", english: "Italian", native: "Italiano" },
  { code: "nl", english: "Dutch", native: "Nederlands" },
  { code: "ru", english: "Russian", native: "Русский" },
  { code: "uk", english: "Ukrainian", native: "Українська" },
  { code: "pl", english: "Polish", native: "Polski" },
  { code: "tr", english: "Turkish", native: "Türkçe" },
  { code: "fa", english: "Persian", native: "فارسی" },
  { code: "ur", english: "Urdu", native: "اردو" },
  { code: "hi", english: "Hindi", native: "हिन्दी" },
  { code: "bn", english: "Bengali", native: "বাংলা" },
  { code: "ta", english: "Tamil", native: "தமிழ்" },
  { code: "te", english: "Telugu", native: "తెలుగు" },
  { code: "ml", english: "Malayalam", native: "മലയാളം" },
  { code: "kn", english: "Kannada", native: "ಕನ್ನಡ" },
  { code: "mr", english: "Marathi", native: "मराठी" },
  { code: "pa", english: "Punjabi", native: "ਪੰਜਾਬੀ" },
  { code: "gu", english: "Gujarati", native: "ગુજરાતી" },
  { code: "zh-Hans", english: "Chinese Simplified", native: "简体中文" },
  { code: "zh-Hant", english: "Chinese Traditional", native: "繁體中文" },
  { code: "ja", english: "Japanese", native: "日本語" },
  { code: "ko", english: "Korean", native: "한국어" },
  { code: "vi", english: "Vietnamese", native: "Tiếng Việt" },
  { code: "th", english: "Thai", native: "ไทย" },
  { code: "id", english: "Indonesian", native: "Bahasa Indonesia" },
  { code: "ms", english: "Malay", native: "Bahasa Melayu" },
  { code: "fil", english: "Filipino", native: "Filipino" },
  { code: "sw", english: "Swahili", native: "Kiswahili" },
  { code: "ha", english: "Hausa", native: "Hausa" },
  { code: "yo", english: "Yoruba", native: "Yorùbá" },
  { code: "ig", english: "Igbo", native: "Igbo" },
  { code: "am", english: "Amharic", native: "አማርኛ" },
  { code: "so", english: "Somali", native: "Soomaali" },
  { code: "he", english: "Hebrew", native: "עברית" },
  { code: "el", english: "Greek", native: "Ελληνικά" },
  { code: "cs", english: "Czech", native: "Čeština" },
  { code: "sk", english: "Slovak", native: "Slovenčina" },
  { code: "hu", english: "Hungarian", native: "Magyar" },
  { code: "ro", english: "Romanian", native: "Română" },
  { code: "bg", english: "Bulgarian", native: "Български" },
  { code: "sr", english: "Serbian", native: "Српски" },
  { code: "hr", english: "Croatian", native: "Hrvatski" },
  { code: "sl", english: "Slovenian", native: "Slovenščina" },
  { code: "da", english: "Danish", native: "Dansk" },
  { code: "sv", english: "Swedish", native: "Svenska" },
  { code: "no", english: "Norwegian", native: "Norsk" },
  { code: "fi", english: "Finnish", native: "Suomi" },
  { code: "is", english: "Icelandic", native: "Íslenska" },
  { code: "ga", english: "Irish", native: "Gaeilge" },
  { code: "cy", english: "Welsh", native: "Cymraeg" },
  { code: "ca", english: "Catalan", native: "Català" },
  { code: "eu", english: "Basque", native: "Euskara" },
  { code: "gl", english: "Galician", native: "Galego" },
  { code: "sq", english: "Albanian", native: "Shqip" },
  { code: "mk", english: "Macedonian", native: "Македонски" },
  { code: "ka", english: "Georgian", native: "ქართული" },
  { code: "hy", english: "Armenian", native: "Հայերեն" },
  { code: "az", english: "Azerbaijani", native: "Azərbaycanca" },
  { code: "kk", english: "Kazakh", native: "Қазақша" },
  { code: "uz", english: "Uzbek", native: "Oʻzbekcha" },
  { code: "ky", english: "Kyrgyz", native: "Кыргызча" },
  { code: "tg", english: "Tajik", native: "Тоҷикӣ" },
  { code: "ps", english: "Pashto", native: "پښتو" },
  { code: "ku", english: "Kurdish", native: "Kurdî" },
  { code: "ne", english: "Nepali", native: "नेपाली" },
  { code: "si", english: "Sinhala", native: "සිංහල" },
  { code: "km", english: "Khmer", native: "ខ្មែរ" },
  { code: "lo", english: "Lao", native: "ລາວ" },
  { code: "my", english: "Burmese", native: "မြန်မာ" },
  { code: "mn", english: "Mongolian", native: "Монгол" },
];


const els = {
  cards: Array.from(document.querySelectorAll(".agent-card")),
  pills: Array.from(document.querySelectorAll(".pill")),
  starters: Array.from(document.querySelectorAll(".starter")),
  provider: document.getElementById("provider"),
  model: document.getElementById("model"),
  searchProvider: document.getElementById("search-provider"),
  prompt: document.getElementById("prompt"),
  run: document.getElementById("run"),
  runStatus: document.getElementById("run-status"),
  resultPanel: document.getElementById("result-panel"),
  resultTitle: document.getElementById("result-title"),
  resultPrompt: document.getElementById("result-prompt"),
  resultBody: document.getElementById("result-body"),
  copyResult: document.getElementById("copy-result"),
  sendTelegram: document.getElementById("send-telegram"),
  sendWebhook: document.getElementById("send-webhook"),
  closeResult: document.getElementById("close-result"),
  githubOwner: document.getElementById("github-owner"),
  githubRepo: document.getElementById("github-repo"),
  githubFetch: document.getElementById("github-fetch"),
  githubOutput: document.getElementById("github-output"),
  rssUrl: document.getElementById("rss-url"),
  rssFetch: document.getElementById("rss-fetch"),
  rssOutput: document.getElementById("rss-output"),
  imagePrompt: document.getElementById("image-prompt"),
  imageGenerate: document.getElementById("image-generate"),
  imageOutput: document.getElementById("image-output"),
  jellykitQuery: document.getElementById("jellykit-query"),
  jellykitSearch: document.getElementById("jellykit-search"),
  jellykitOutput: document.getElementById("jellykit-output"),
  metricoolToken: document.getElementById("metricool-token"),
  metricoolUserId: document.getElementById("metricool-user-id"),
  metricoolBlogId: document.getElementById("metricool-blog-id"),
  metricoolBrands: document.getElementById("metricool-brands"),
  metricoolPosts: document.getElementById("metricool-posts"),
  metricoolText: document.getElementById("metricool-text"),
  metricoolDatetime: document.getElementById("metricool-datetime"),
  metricoolNetwork: document.getElementById("metricool-network"),
  metricoolAutopublish: document.getElementById("metricool-autopublish"),
  metricoolConfirm: document.getElementById("metricool-confirm"),
  metricoolSchedule: document.getElementById("metricool-schedule"),
  metricoolOutput: document.getElementById("metricool-output"),
  voiceLanguage: document.getElementById("voice-language"),
  voiceText: document.getElementById("voice-text"),
  voiceRate: document.getElementById("voice-rate"),
  voicePitch: document.getElementById("voice-pitch"),
  voiceSpeak: document.getElementById("voice-speak"),
  voiceStop: document.getElementById("voice-stop"),
  voiceDictate: document.getElementById("voice-dictate"),
  voiceToComposer: document.getElementById("voice-to-composer"),
  voiceRecord: document.getElementById("voice-record"),
  voiceRecordStop: document.getElementById("voice-record-stop"),
  voiceRecordDownload: document.getElementById("voice-record-download"),
  voiceAudio: document.getElementById("voice-audio"),
  voiceServerUrl: document.getElementById("voice-server-url"),
  voiceServerToken: document.getElementById("voice-server-token"),
  voiceServerModel: document.getElementById("voice-server-model"),
  voiceServerVoice: document.getElementById("voice-server-voice"),
  voiceServerHealth: document.getElementById("voice-server-health"),
  voiceServerSpeak: document.getElementById("voice-server-speak"),
  voiceServerDownload: document.getElementById("voice-server-download"),
  voiceOutput: document.getElementById("voice-output"),
  toolStatus: document.getElementById("tool-status"),
  historySearch: document.getElementById("history-search"),
  historyAgent: document.getElementById("history-agent"),
  historyStatus: document.getElementById("history-status"),
  historyEmpty: document.getElementById("history-empty"),
  historyList: document.getElementById("history-list"),
  memoryEnabled: document.getElementById("memory-enabled"),
  memoryTitle: document.getElementById("memory-title"),
  memoryText: document.getElementById("memory-text"),
  memoryAdd: document.getElementById("memory-add"),
  memoryStatus: document.getElementById("memory-status"),
  memoryList: document.getElementById("memory-list"),
  accountStatus: document.getElementById("account-status"),
  quotaStatus: document.getElementById("quota-status"),
  authBox: document.getElementById("auth-box"),
  authEmail: document.getElementById("auth-email"),
  authPassword: document.getElementById("auth-password"),
  authRegister: document.getElementById("auth-register"),
  authLogin: document.getElementById("auth-login"),
  authLogout: document.getElementById("auth-logout"),
  authStatus: document.getElementById("auth-status"),
  connectorsList: document.getElementById("connectors-list"),
  languagesList: document.getElementById("languages-list"),
  byokKey: document.getElementById("byok-key"),
  byokKeyLabel: document.getElementById("byok-key-label"),
  openclawBaseRow: document.getElementById("openclaw-base-row"),
  openclawBaseUrl: document.getElementById("openclaw-base-url"),
  headerAccount: document.getElementById("header-account"),
  headerAvatar: document.getElementById("header-avatar"),
  headerAccountLabel: document.getElementById("header-account-label"),
  telegramBotLoginNote: document.getElementById("telegram-bot-login-note"),
  telegramBotMain: document.getElementById("telegram-bot-main"),
  telegramBotPublicHint: document.getElementById("telegram-bot-public-hint"),
  telegramBotToken: document.getElementById("telegram-bot-token"),
  telegramBotProvider: document.getElementById("telegram-bot-provider"),
  telegramBotProviderKey: document.getElementById("telegram-bot-provider-key"),
  telegramBotModel: document.getElementById("telegram-bot-model"),
  telegramBotConnect: document.getElementById("telegram-bot-connect"),
  telegramBotDisconnect: document.getElementById("telegram-bot-disconnect"),
  telegramBotNewCode: document.getElementById("telegram-bot-new-code"),
  telegramBotLink: document.getElementById("telegram-bot-link"),
  telegramBotLinkCode: document.getElementById("telegram-bot-link-code"),
  telegramBotLinkInstruction: document.getElementById("telegram-bot-link-instruction"),
  telegramBotStatus: document.getElementById("telegram-bot-status"),
  workflowLoginNote: document.getElementById("workflow-login-note"),
  workflowMain: document.getElementById("workflow-main"),
  workflowTemplates: document.getElementById("workflow-templates"),
  workflowList: document.getElementById("workflow-list"),
  workflowName: document.getElementById("workflow-name"),
  workflowSteps: document.getElementById("workflow-steps"),
  workflowAddStep: document.getElementById("workflow-add-step"),
  workflowNew: document.getElementById("workflow-new"),
  workflowSave: document.getElementById("workflow-save"),
  workflowRunInput: document.getElementById("workflow-run-input"),
  workflowRun: document.getElementById("workflow-run"),
  workflowStatus: document.getElementById("workflow-status"),
  workflowResults: document.getElementById("workflow-results"),
};

let selectedAgent = "chat";
let currentTask = null;
let connectorsData = null;
let csrfToken = "";
let accountData = null;
async function apiFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
  return fetch(url, { ...options, headers, credentials: "same-origin" });
}
function renderQuota(quota) {
  els.quotaStatus.textContent = "Unlimited";
}
function renderHeaderAccount() {
  if (!els.headerAccount || !els.headerAvatar || !els.headerAccountLabel) return;
  const email = accountData && accountData.authenticated && accountData.user ? String(accountData.user.email || "") : "";
  if (!email) {
    els.headerAvatar.hidden = true;
    els.headerAvatar.textContent = "";
    els.headerAccountLabel.textContent = "Sign in";
    els.headerAccount.classList.remove("signed-in");
    const dn=document.getElementById("drawer-account-name"); if(dn) dn.textContent="Guest";
    return;
  }
  const prefix = email.split("@")[0] || email;
  const short = prefix.length > 10 ? prefix.slice(0, 10) + "\u2026" : prefix;
  const initial = (prefix.match(/[\p{L}\p{N}]/u) || ["?"])[0].toUpperCase();
  els.headerAvatar.textContent = initial;
  els.headerAvatar.hidden = false;
  els.headerAccountLabel.textContent = "Signed in as " + email;
  els.headerAccount.classList.add("signed-in");
  const dn=document.getElementById("drawer-account-name"); if(dn) dn.textContent=short;
}

// Agent memory: account notes via /api/memory; anonymous notes localStorage only.
const MEMORY_STORAGE_KEY = "nexus-ai-memory-v1";
let memoryNotes = [];
let memoryEnabled = true;
function loadLocalMemory() {
  try {
    const raw = JSON.parse(localStorage.getItem(MEMORY_STORAGE_KEY) || "{}");
    memoryEnabled = raw.enabled !== false;
    memoryNotes = Array.isArray(raw.notes) ? raw.notes.filter(n => n && typeof n.text === "string").slice(0, 50) : [];
  } catch { memoryEnabled = true; memoryNotes = []; }
}
function saveLocalMemory() {
  try { localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify({ enabled: memoryEnabled, notes: memoryNotes.slice(0, 50) })); } catch {}
}
function renderMemory() {
  if (!els.memoryList) return;
  els.memoryEnabled.checked = memoryEnabled;
  els.memoryList.textContent = "";
  if (!memoryNotes.length) {
    els.memoryList.appendChild(el("li", "memory-empty", "No notes yet."));
  }
  memoryNotes.forEach((note) => {
    const item = el("li", "memory-item");
    const main = el("div", "memory-item-main");
    if (note.title) main.appendChild(el("strong", "", note.title));
    main.appendChild(el("p", "", note.text));
    const del = el("button", "ghost-btn memory-delete", "Delete");
    del.type = "button";
    del.addEventListener("click", () => deleteMemoryNote(note.id));
    item.appendChild(main); item.appendChild(del);
    els.memoryList.appendChild(item);
  });
  els.memoryStatus.textContent = (accountData && accountData.authenticated)
    ? `${memoryNotes.length}/50 notes · saved to your account`
    : `${memoryNotes.length}/50 notes · this browser only`;
}
async function memoryApi(payload) {
  const response = await apiFetch("/api/memory", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Memory request failed.");
  memoryNotes = Array.isArray(data.notes) ? data.notes : [];
  memoryEnabled = data.enabled !== false;
  renderMemory();
  return data;
}
async function loadMemory() {
  if (accountData && accountData.authenticated) {
    try { await memoryApi({ action: "list" }); return; } catch { /* fall through to local view */ }
  }
  loadLocalMemory(); renderMemory();
}
async function addMemoryNote() {
  const title = els.memoryTitle.value.trim();
  const text = els.memoryText.value.trim();
  if (!text) { els.memoryStatus.textContent = "Write a note first."; return; }
  if (text.length > 500 || title.length > 80) { els.memoryStatus.textContent = "Note too long (title 80, text 500 max)."; return; }
  try {
    if (accountData && accountData.authenticated) await memoryApi({ action: "add", title, text });
    else {
      if (memoryNotes.length >= 50) { els.memoryStatus.textContent = "Memory is full (50 notes). Delete one first."; return; }
      memoryNotes.unshift({ id: "local-" + Date.now(), title, text });
      saveLocalMemory(); renderMemory();
    }
    els.memoryTitle.value = ""; els.memoryText.value = "";
  } catch (err) { els.memoryStatus.textContent = err.message; }
}
async function deleteMemoryNote(id) {
  try {
    if (accountData && accountData.authenticated) await memoryApi({ action: "delete", id });
    else { memoryNotes = memoryNotes.filter(n => n.id !== id); saveLocalMemory(); renderMemory(); }
  } catch (err) { els.memoryStatus.textContent = err.message; }
}
async function toggleMemory() {
  memoryEnabled = els.memoryEnabled.checked;
  try {
    if (accountData && accountData.authenticated) await memoryApi({ action: "toggle", enabled: memoryEnabled });
    else { saveLocalMemory(); renderMemory(); }
  } catch (err) { els.memoryStatus.textContent = err.message; }
}


// Per-user Telegram bot (drawer): own BotFather token + own provider key,
// sent once on Connect and encrypted server-side; never stored in browser.
function renderTelegramBot(data) {
  if (!els.telegramBotMain) return;
  const loggedIn = Boolean(accountData && accountData.authenticated);
  els.telegramBotLoginNote.hidden = loggedIn;
  els.telegramBotMain.hidden = !loggedIn;
  if (!loggedIn || !data) return;
  const hint = data.publicBaseUrlHint || data.encryptionHint || "";
  els.telegramBotPublicHint.hidden = !hint;
  els.telegramBotPublicHint.textContent = hint;
  const connected = Boolean(data.connected);
  els.telegramBotConnect.hidden = connected;
  els.telegramBotDisconnect.hidden = !connected;
  els.telegramBotNewCode.hidden = !connected;
  [els.telegramBotToken, els.telegramBotProvider, els.telegramBotProviderKey, els.telegramBotModel]
    .forEach((field) => { if (field) field.disabled = connected; });
  if (connected && data.provider) els.telegramBotProvider.value = data.provider;
  if (connected) {
    els.telegramBotStatus.textContent =
      `Connected: @${data.botUsername || "bot"} · ${data.provider || ""}${data.model ? "/" + data.model : ""} · ` +
      (data.linked ? "chat linked ✓ — message your bot in Telegram." : "not linked yet — send the link code to your bot.");
  } else if (!els.telegramBotStatus.textContent) {
    els.telegramBotStatus.textContent = "Not connected yet.";
  }
  if (data.linkCode) {
    els.telegramBotLink.hidden = false;
    els.telegramBotLinkCode.textContent = data.linkCode;
    els.telegramBotLinkInstruction.textContent = data.linkInstruction || "";
  } else if (data.linked) {
    els.telegramBotLink.hidden = true;
  }
}
async function telegramBotApi(payload) {
  const response = await apiFetch("/api/telegram-bot", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Telegram bot request failed.");
  return data;
}
async function loadTelegramBot() {
  if (!(accountData && accountData.authenticated)) { renderTelegramBot(null); return; }
  try { renderTelegramBot(await telegramBotApi({ action: "status" })); }
  catch (err) { if (els.telegramBotStatus) els.telegramBotStatus.textContent = err.message; }
}
async function connectTelegramBot() {
  const botToken = els.telegramBotToken.value.trim();
  const providerApiKey = els.telegramBotProviderKey.value.trim();
  if (!botToken || !providerApiKey) {
    els.telegramBotStatus.textContent = "Paste your BotFather bot token and your provider API key first.";
    (!botToken ? els.telegramBotToken : els.telegramBotProviderKey).focus();
    return;
  }
  els.telegramBotConnect.disabled = true;
  els.telegramBotStatus.textContent = "Verifying your bot with Telegram…";
  try {
    const data = await telegramBotApi({
      action: "connect",
      botToken,
      provider: els.telegramBotProvider.value,
      providerApiKey,
      model: els.telegramBotModel.value.trim() || undefined,
    });
    // Secrets are encrypted server-side now; clear them from the page.
    els.telegramBotToken.value = "";
    els.telegramBotProviderKey.value = "";
    renderTelegramBot(data);
  } catch (err) {
    els.telegramBotStatus.textContent = err.message;
  } finally {
    els.telegramBotConnect.disabled = false;
  }
}
async function disconnectTelegramBot() {
  if (!window.confirm("Disconnect your Telegram bot? The webhook is deleted and your stored bot token + provider key are wiped.")) return;
  els.telegramBotDisconnect.disabled = true;
  try {
    const data = await telegramBotApi({ action: "disconnect" });
    els.telegramBotToken.value = "";
    els.telegramBotProviderKey.value = "";
    els.telegramBotLink.hidden = true;
    els.telegramBotStatus.textContent = data.warning || "Disconnected ✓ Webhook deleted, secrets wiped.";
    renderTelegramBot(data);
    els.telegramBotStatus.textContent = data.warning || "Disconnected ✓ Webhook deleted, secrets wiped.";
  } catch (err) {
    els.telegramBotStatus.textContent = err.message;
  } finally {
    els.telegramBotDisconnect.disabled = false;
  }
}
async function newTelegramLinkCode() {
  els.telegramBotNewCode.disabled = true;
  try {
    renderTelegramBot(await telegramBotApi({ action: "new-link-code" }));
  } catch (err) {
    els.telegramBotStatus.textContent = err.message;
  } finally {
    els.telegramBotNewCode.disabled = false;
  }
}


// Automation workflows (drawer): saved agent chains on the account.
// Provider + BYOK key are read from the Advanced fields per run only,
// exactly like a normal agent run, and are never stored.
const WORKFLOW_TEMPLATES = {
  "content-post": {
    name: "Content post",
    steps: [
      { agent: "research", prompt: "Research the key facts, angles and audience for a post about: {{input}}" },
      { agent: "chat", prompt: "Write a clear, ready-to-post draft about {{input}} using this research:\n{{previous}}" },
      { agent: "automation", prompt: "Turn this draft into a short posting checklist (do not post anything yourself):\n{{previous}}" },
    ],
  },
  "business-idea": {
    name: "Business idea",
    steps: [
      { agent: "research", prompt: "Research the market, competitors and risks for this business idea: {{input}}" },
      { agent: "chat", prompt: "Shape this into a simple offer: who it is for, what they get, and a fair first price. Idea: {{input}}\nResearch:\n{{previous}}" },
      { agent: "automation", prompt: "Give a step-by-step checklist to validate and sell the first version from a phone with little or no budget:\n{{previous}}" },
    ],
  },
  "study-summary": {
    name: "Study summary",
    steps: [
      { agent: "chat", prompt: "Summarise this study material clearly, keeping the key definitions:\n{{input}}" },
      { agent: "chat", prompt: "Turn this summary into key points and simple flashcards (question / answer):\n{{previous}}" },
      { agent: "automation", prompt: "Make a short revision checklist and self-test from these flashcards:\n{{previous}}" },
    ],
  },
};
const WORKFLOW_STEP_AGENTS = [
  ["research", "Research"],
  ["chat", "AI Chat"],
  ["automation", "Automation"],
  ["coding", "Coding"],
];
let workflows = [];
let selectedWorkflowId = "";
let editingWorkflowId = "";

function workflowStatus(message) {
  if (els.workflowStatus) els.workflowStatus.textContent = message || "";
}

async function workflowApi(payload) {
  const response = await apiFetch("/api/workflows", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Workflow request failed.");
  if (Array.isArray(data.workflows)) workflows = data.workflows;
  return data;
}

function renderWorkflowList() {
  if (!els.workflowList) return;
  els.workflowList.textContent = "";
  if (!workflows.length) {
    els.workflowList.appendChild(el("li", "workflow-empty", "No workflows yet. Add a template above or save your own below."));
  }
  workflows.forEach((workflow) => {
    const item = el("li", "workflow-item" + (workflow.id === selectedWorkflowId ? " selected" : ""));
    const main = el("button", "workflow-item-main");
    main.type = "button";
    main.title = "Select this workflow to run";
    main.appendChild(el("strong", "", workflow.name));
    main.appendChild(el("p", "", workflow.steps.map((s) => AGENT_NAMES[s.agent] || s.agent).join(" → ")));
    main.addEventListener("click", () => {
      selectedWorkflowId = workflow.id;
      renderWorkflowList();
      workflowStatus(`Selected “${workflow.name}”. Write the run input, then tap Run workflow.`);
      if (els.workflowRunInput) els.workflowRunInput.focus();
    });
    const edit = el("button", "ghost-btn", "Edit");
    edit.type = "button";
    edit.addEventListener("click", () => editWorkflow(workflow));
    const del = el("button", "ghost-btn", "Delete");
    del.type = "button";
    del.addEventListener("click", () => deleteWorkflow(workflow));
    const actions = el("div", "workflow-item-actions");
    actions.appendChild(edit);
    actions.appendChild(del);
    item.appendChild(main);
    item.appendChild(actions);
    els.workflowList.appendChild(item);
  });
}

function workflowStepRow(step) {
  const row = el("div", "workflow-step");
  const head = el("div", "workflow-step-head");
  const select = document.createElement("select");
  select.className = "workflow-step-agent";
  select.setAttribute("aria-label", "Step agent");
  WORKFLOW_STEP_AGENTS.forEach(([value, label]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
  });
  select.value = step && step.agent ? step.agent : "chat";
  const remove = el("button", "ghost-btn workflow-step-remove", "Remove");
  remove.type = "button";
  remove.addEventListener("click", () => {
    if (els.workflowSteps.children.length <= 1) {
      workflowStatus("A workflow needs at least one step.");
      return;
    }
    row.remove();
    renumberWorkflowSteps();
  });
  head.appendChild(el("span", "workflow-step-number", ""));
  head.appendChild(select);
  head.appendChild(remove);
  const area = document.createElement("textarea");
  area.className = "workflow-step-prompt";
  area.rows = 3;
  area.maxLength = 2000;
  area.setAttribute("dir", "auto");
  area.placeholder = "Step prompt… use {{input}} and {{previous}}";
  area.setAttribute("aria-label", "Step prompt template");
  area.value = step && step.prompt ? step.prompt : "";
  row.appendChild(head);
  row.appendChild(area);
  return row;
}

function renumberWorkflowSteps() {
  if (!els.workflowSteps) return;
  Array.from(els.workflowSteps.children).forEach((row, i) => {
    const label = row.querySelector(".workflow-step-number");
    if (label) label.textContent = `Step ${i + 1}`;
  });
  if (els.workflowAddStep) els.workflowAddStep.disabled = els.workflowSteps.children.length >= 5;
}

function setWorkflowEditor(name, steps) {
  if (els.workflowName) els.workflowName.value = name || "";
  if (!els.workflowSteps) return;
  els.workflowSteps.textContent = "";
  (steps && steps.length ? steps : [{ agent: "chat", prompt: "" }])
    .slice(0, 5)
    .forEach((step) => els.workflowSteps.appendChild(workflowStepRow(step)));
  renumberWorkflowSteps();
}

function readWorkflowEditor() {
  const steps = Array.from(els.workflowSteps.children).map((row) => ({
    agent: row.querySelector(".workflow-step-agent").value,
    prompt: row.querySelector(".workflow-step-prompt").value.trim(),
  }));
  return { name: els.workflowName.value.trim(), steps };
}

function editWorkflow(workflow) {
  editingWorkflowId = workflow.id;
  selectedWorkflowId = workflow.id;
  setWorkflowEditor(workflow.name, workflow.steps);
  renderWorkflowList();
  workflowStatus(`Editing “${workflow.name}” — change the steps, then Save workflow.`);
  if (els.workflowName) els.workflowName.focus();
}

function newWorkflow() {
  editingWorkflowId = "";
  setWorkflowEditor("", [{ agent: "research", prompt: "Research: {{input}}" }]);
  workflowStatus("New workflow — name it, add up to 5 steps, then Save workflow.");
  if (els.workflowName) els.workflowName.focus();
}

async function saveWorkflow() {
  const { name, steps } = readWorkflowEditor();
  if (!name) { workflowStatus("Give the workflow a name first."); els.workflowName.focus(); return; }
  if (steps.some((s) => !s.prompt)) { workflowStatus("Every step needs a prompt template."); return; }
  els.workflowSave.disabled = true;
  try {
    const data = editingWorkflowId
      ? await workflowApi({ action: "update", id: editingWorkflowId, name, steps })
      : await workflowApi({ action: "create", name, steps });
    if (data.workflow) {
      editingWorkflowId = data.workflow.id;
      selectedWorkflowId = data.workflow.id;
    }
    renderWorkflowList();
    workflowStatus(`Saved “${name}” ✓ Write the run input, then tap Run workflow.`);
  } catch (err) {
    workflowStatus(err.message);
  } finally {
    els.workflowSave.disabled = false;
  }
}

async function deleteWorkflow(workflow) {
  if (!window.confirm(`Delete workflow “${workflow.name}”?`)) return;
  try {
    await workflowApi({ action: "delete", id: workflow.id });
    if (selectedWorkflowId === workflow.id) selectedWorkflowId = "";
    if (editingWorkflowId === workflow.id) { editingWorkflowId = ""; setWorkflowEditor("", null); }
    renderWorkflowList();
    workflowStatus(`Deleted “${workflow.name}”.`);
  } catch (err) {
    workflowStatus(err.message);
  }
}

async function addWorkflowTemplate(key) {
  const template = WORKFLOW_TEMPLATES[key];
  if (!template) return;
  try {
    const data = await workflowApi({ action: "create", name: template.name, steps: template.steps });
    if (data.workflow) {
      selectedWorkflowId = data.workflow.id;
      editingWorkflowId = data.workflow.id;
      setWorkflowEditor(data.workflow.name, data.workflow.steps);
    }
    renderWorkflowList();
    workflowStatus(`Added “${template.name}” ✓ Write the run input, then tap Run workflow.`);
    if (els.workflowRunInput) els.workflowRunInput.focus();
  } catch (err) {
    workflowStatus(err.message);
  }
}

function renderWorkflowResults(data) {
  if (!els.workflowResults) return;
  els.workflowResults.textContent = "";
  (data.results || []).forEach((stepResult) => {
    const box = el("div", "workflow-result" + (stepResult.status === "failed" ? " failed" : ""));
    box.appendChild(el("h4", "",
      `Step ${stepResult.step} · ${AGENT_NAMES[stepResult.agent] || stepResult.agent} · ${stepResult.status}`));
    const body = el("p", "", stepResult.status === "failed" ? (stepResult.error || "Failed.") : (stepResult.result || ""));
    body.setAttribute("dir", "auto");
    box.appendChild(body);
    if (stepResult.status === "completed" && stepResult.result) {
      const copy = el("button", "ghost-btn", "Copy step result");
      copy.type = "button";
      copy.addEventListener("click", () => copyText(stepResult.result, copy));
      box.appendChild(copy);
    }
    els.workflowResults.appendChild(box);
  });
}

async function runWorkflow() {
  const workflow = workflows.find((w) => w.id === selectedWorkflowId);
  if (!workflow) {
    workflowStatus("Select a saved workflow first (tap its name in the list), or add a template.");
    return;
  }
  const input = els.workflowRunInput.value.trim();
  if (!input) { workflowStatus("Write the run input first."); els.workflowRunInput.focus(); return; }
  if (els.provider.value === "openclaw" && (!els.byokKey.value.trim() || !els.openclawBaseUrl.value.trim())) {
    workflowStatus("OpenClaw is BYOK: enter your gateway token and gateway URL in Advanced first.");
    return;
  }
  els.workflowRun.disabled = true;
  workflowStatus(`Running “${workflow.name}” — ${workflow.steps.length} step(s), one by one…`);
  if (els.workflowResults) els.workflowResults.textContent = "";
  try {
    const data = await workflowApi({
      action: "run",
      id: workflow.id,
      input,
      provider: els.provider.value || undefined,
      model: els.model.value.trim() || undefined,
      searchProvider: els.searchProvider.value,
      byok: els.byokKey.value.trim()
        ? {
            apiKey: els.byokKey.value.trim(),
            ...(els.provider.value === "openclaw" ? { baseUrl: els.openclawBaseUrl.value.trim() } : {}),
          }
        : undefined,
    });
    if (data.quota) renderQuota(data.quota);
    renderWorkflowResults(data);
    workflowStatus(data.ok ? "Workflow done ✓" : (data.error || "Workflow stopped."));
  } catch (err) {
    workflowStatus(err.message);
  } finally {
    els.workflowRun.disabled = false;
  }
}

async function loadWorkflows() {
  if (!els.workflowMain) return;
  const loggedIn = Boolean(accountData && accountData.authenticated);
  if (els.workflowLoginNote) els.workflowLoginNote.hidden = loggedIn;
  els.workflowMain.hidden = !loggedIn;
  if (!loggedIn) {
    workflows = [];
    selectedWorkflowId = "";
    editingWorkflowId = "";
    renderWorkflowList();
    if (els.workflowResults) els.workflowResults.textContent = "";
    return;
  }
  try {
    await workflowApi({ action: "list" });
    if (!workflows.some((w) => w.id === selectedWorkflowId)) selectedWorkflowId = "";
    renderWorkflowList();
    if (!els.workflowSteps.children.length) setWorkflowEditor("", null);
  } catch (err) {
    workflowStatus(err.message);
  }
}

async function loadAccount() {
  try {
    const meRes = await apiFetch("/api/me");
    accountData = await meRes.json();
    csrfToken = accountData.csrfToken || csrfToken;
    els.accountStatus.hidden = !accountData.authenticated;
    els.accountStatus.textContent = accountData.authenticated
      ? accountData.user.email : "";
    els.authBox.hidden = accountData.authenticated; els.authLogout.hidden = !accountData.authenticated;
    const accountControls = document.getElementById("account-controls"); if (accountControls) accountControls.hidden = !accountData.authenticated;
    renderHeaderAccount(); renderQuota(accountData.quota); loadMemory(); loadTelegramBot(); loadWorkflows(); loadSchedules();
  } catch { accountData = null; renderHeaderAccount(); renderTelegramBot(null); loadWorkflows(); els.accountStatus.hidden = false; els.accountStatus.textContent = "Unavailable."; }
}
async function authAction(path) {
  els.authStatus.textContent = "Working…";
  try {
    const response = await apiFetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: els.authEmail.value.trim(), password: els.authPassword.value }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Could not create account. Try again.");
    csrfToken = data.csrfToken || csrfToken; els.authPassword.value = ""; els.authStatus.textContent = "Done ✓";
    await loadAccount();
  } catch (err) { els.authStatus.textContent = err.message; }
}


function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory(tasks) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch {
    // Storage full or unavailable: the app still works for this session.
  }
}

let history = loadHistory();

function selectAgent(agent) {
  if (!AGENT_NAMES[agent]) return;
  selectedAgent = agent;
  els.cards.forEach((card) => {
    const active = card.dataset.agent === agent;
    card.classList.toggle("selected", active);
    card.setAttribute("aria-pressed", String(active));
  });
  els.pills.forEach((pill) => {
    const active = pill.dataset.agent === agent;
    pill.classList.toggle("selected", active);
    pill.setAttribute("aria-pressed", String(active));
  });
}

function setStatus(message, isError) {
  els.runStatus.textContent = message || "";
  els.runStatus.classList.toggle("error", Boolean(isError));
}

function setToolStatus(message, isError) {
  els.toolStatus.textContent = message || "";
  els.toolStatus.classList.toggle("error", Boolean(isError));
}

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  if (button) {
    const original = button.textContent;
    button.textContent = "Copied ✓";
    setTimeout(() => {
      button.textContent = original;
    }, 1500);
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (typeof text === "string") node.textContent = text;
  return node;
}

// ---------------------------------------------------------------------------
// Languages: informational list only — no language choice. The server
// instructs the model to answer in the language/dialect the user wrote in.
// ---------------------------------------------------------------------------

function initLanguages() {
  if (!els.languagesList) return;
  // Informational only. Render 18 chips first (like the preview) so the
  // drawer scrolls smoothly on mid-range phones; expand on demand.
  const VISIBLE = 18;
  let expanded = false;
  function chipFor(language) {
    const chip = el("span", "language-chip");
    chip.title = language.english;
    const native = el("span", "language-native", language.native);
    native.setAttribute("dir", "auto");
    native.setAttribute("lang", language.code === "darija" ? "ar-DZ" : language.code);
    chip.appendChild(native);
    return chip;
  }
  function render() {
    els.languagesList.textContent = "";
    const shown = expanded ? LANGUAGES : LANGUAGES.slice(0, VISIBLE);
    shown.forEach((language) => els.languagesList.appendChild(chipFor(language)));
    if (LANGUAGES.length > VISIBLE) {
      const more = el("button", "language-chip language-more",
        expanded ? "Show less" : "+" + (LANGUAGES.length - VISIBLE) + " more");
      more.type = "button";
      more.setAttribute("aria-expanded", expanded ? "true" : "false");
      more.addEventListener("click", () => { expanded = !expanded; render(); });
      els.languagesList.appendChild(more);
    }
  }
  render();
}

function safeLink(url, text) {
  let parsed = null;
  try { parsed = new URL(String(url)); } catch { parsed = null; }
  if (!parsed || (parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.username || parsed.password) {
    return el("span", "", text);
  }
  const link = document.createElement("a");
  link.href = parsed.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = text;
  return link;
}

/**
 * Render a result safely: text via textContent (never innerHTML),
 * fenced code blocks become copyable <pre> blocks.
 */
function renderResult(text) {
  els.resultBody.textContent = "";
  const parts = String(text).split(/```(\w*)\n?([\s\S]*?)```/g);
  for (let i = 0; i < parts.length; i += 3) {
    const plain = parts[i];
    if (plain && plain.trim()) {
      plain
        .split(/\n{2,}/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean)
        .forEach((paragraph) => {
          els.resultBody.appendChild(el("p", "", paragraph));
        });
    }
    const code = parts[i + 2];
    if (typeof code === "string") {
      const wrapper = el("div", "code-block");
      const pre = document.createElement("pre");
      const codeEl = document.createElement("code");
      codeEl.textContent = code.replace(/\n$/, "");
      pre.appendChild(codeEl);
      const copyBtn = el("button", "code-copy", "Copy code");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", () => copyText(codeEl.textContent, copyBtn));
      wrapper.appendChild(pre);
      wrapper.appendChild(copyBtn);
      const codeLang = String(parts[i + 1] || "").toLowerCase();
      if (["js", "javascript", "html", "xml"].includes(codeLang) && window.NexusOpenInCode) {
        const openBtn = el("button", "code-copy", "Open in Code tool");
        openBtn.type = "button";
        openBtn.addEventListener("click", () => window.NexusOpenInCode(codeEl.textContent, codeLang));
        wrapper.appendChild(openBtn);
      }
      els.resultBody.appendChild(wrapper);
    }
  }
}

function showTask(task) {
  currentTask = task;
  const providerNote = task.provider ? ` · ${task.provider}${task.model ? `/${task.model}` : ""}` : "";
  els.resultTitle.textContent = `${AGENT_NAMES[task.agent] || task.agent} — ${task.status}${providerNote}`;
  els.resultPrompt.textContent = task.prompt;
  renderResult(task.result || task.error || "");
  els.resultPanel.hidden = false;
  els.resultPanel.scrollIntoView({ behavior: "smooth", block: "start" });
}

function addToHistory(task) {
  history.unshift(task);
  saveHistory(history);
  renderHistory();
}

function newTask(agent, prompt) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    agent,
    prompt,
    result: "",
    error: "",
    status: "failed",
    provider: null,
    model: null,
    createdAt: new Date().toISOString(),
  };
}

function renderHistory() {
  const query = els.historySearch.value.trim().toLowerCase();
  const agentFilter = els.historyAgent.value;
  const statusFilter = els.historyStatus.value;

  const visible = history.filter((task) => {
    if (agentFilter && task.agent !== agentFilter) return false;
    if (statusFilter && task.status !== statusFilter) return false;
    if (
      query &&
      !`${task.prompt} ${task.result || ""} ${task.error || ""}`.toLowerCase().includes(query)
    ) {
      return false;
    }
    return true;
  });

  els.historyList.textContent = "";
  els.historyEmpty.hidden = visible.length > 0;
  els.historyEmpty.textContent = history.length === 0 ? "No tasks." : "No matches.";

  visible.forEach((task) => {
    const item = el("li", "history-item");
    const main = el("button", "history-main");
    main.type = "button";
    main.title = "Open task";

    const meta = el("div", "history-meta");
    const date = new Date(task.createdAt);
    meta.textContent = `${AGENT_NAMES[task.agent] || task.agent} · ${date.toLocaleString()} `;
    const safeStatus = ["completed", "failed"].includes(task.status) ? task.status : "failed";
    const chip = el("span", `status-chip status-${safeStatus}`, safeStatus);
    meta.appendChild(chip);

    const promptLine = el("p", "history-prompt", task.prompt);
    promptLine.setAttribute("dir", "auto");

    main.appendChild(meta);
    main.appendChild(promptLine);
    main.addEventListener("click", () => showTask(task));

    const deleteBtn = el("button", "delete-btn", "Delete");
    deleteBtn.type = "button";
    deleteBtn.addEventListener("click", () => {
      if (!window.confirm("Delete this saved task?")) return;
      history = history.filter((entry) => entry.id !== task.id);
      saveHistory(history);
      renderHistory();
    });

    item.appendChild(main);
    item.appendChild(deleteBtn);
    els.historyList.appendChild(item);
  });

}

// ---------------------------------------------------------------------------
// Provider picker
// ---------------------------------------------------------------------------

function updateProviderHint() {
  const isOpenClaw = els.provider.value === "openclaw";
  if (els.openclawBaseRow) els.openclawBaseRow.hidden = !isOpenClaw;
  if (els.byokKeyLabel) els.byokKeyLabel.textContent = isOpenClaw ? "Gateway token" : "API key";
  els.byokKey.placeholder = isOpenClaw ? "Gateway token" : "API key";
  if (!connectorsData) return;
  const provider = connectorsData.providers.find((p) => p.id === els.provider.value);
  if (!provider) return;
  els.model.placeholder = provider.defaultModel ? `Default: ${provider.defaultModel}` : "Model";
}

function renderConnectors() {
  if (!els.connectorsList || !connectorsData) return;
  const short = { "GitHub (read-only)": "GitHub", "RSS / Atom reader": "RSS / Atom", "Image generation": "Image", "Custom (AI_*)": "Custom", "Ollama (local)": "Ollama", "Engineering Skills": "Skills" };
  const items = [
    ...(connectorsData.providers || []),
    ...(connectorsData.search || []),
    ...(connectorsData.connectors || []),
  ];
  els.connectorsList.textContent = "";
  items.forEach((item) => {
    const chip = el("div", `connector-chip${item.configured ? " is-on" : ""}`);
    const state = item.byokOnly ? "BYOK available — use your own token" : item.configured ? "configured" : "not configured";
    chip.setAttribute("aria-label", `${short[item.label] || item.label}: ${state}`);
    chip.title = state;
    chip.appendChild(el("span", "connector-dot", ""));
    chip.appendChild(el("span", "connector-name", `${short[item.label] || item.label}${item.byokOnly ? " · BYOK" : ""}`));
    els.connectorsList.appendChild(chip);
  });
}

async function loadConnectors() {
  try {
    const response = await fetch("/api/connectors");
    if (!response.ok) throw new Error("connectors unavailable");
    connectorsData = await response.json();
    renderConnectors();
    populateEngineeringSkills();
  } catch {
    return;
  }

  // Provider picker: unconfigured providers stay visible but disabled.
  els.provider.textContent = "";
  let firstConfigured = null;
  connectorsData.providers.forEach((provider) => {
    const option = document.createElement("option");
    option.value = provider.id;
    option.textContent = provider.label;
    els.provider.appendChild(option);
    // BYOK-only (OpenClaw) has no operator credentials: never the default.
    if (provider.configured && !provider.byokOnly && !firstConfigured) firstConfigured = provider.id;
  });
  els.provider.value = firstConfigured || "poe";
  updateProviderHint();

  // Search picker: disable unconfigured search providers.
  connectorsData.search.forEach((search) => {
    const option = els.searchProvider.querySelector(`option[value="${search.id}"]`);
    if (option && !search.configured) {
      option.disabled = true;
      option.textContent = search.label;
    }
  });

}

// ---------------------------------------------------------------------------
// Agent run
// ---------------------------------------------------------------------------

async function runAgent() {
  const prompt = els.prompt.value.trim();
  if (!prompt) {
    setStatus("Write a task first.", true);
    els.prompt.focus();
    return;
  }

  if (els.provider.value === "openclaw" && (!els.byokKey.value.trim() || !els.openclawBaseUrl.value.trim())) {
    setStatus("OpenClaw is BYOK: enter your gateway token and gateway URL first.", true);
    (els.byokKey.value.trim() ? els.openclawBaseUrl : els.byokKey).focus();
    return;
  }

  els.run.disabled = true;
  els.run.classList.add("running");
  els.run.setAttribute("aria-label", "Running…");
  setStatus("Working…", false);

  const task = newTask(selectedAgent, prompt);
  try {
    const response = await apiFetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agent: selectedAgent,
        prompt,
        provider: els.provider.value || undefined,
        model: els.model.value.trim() || undefined,
        searchProvider: els.searchProvider.value,
        memory: (!(accountData && accountData.authenticated) && memoryEnabled && memoryNotes.length) ? { enabled: true, notes: memoryNotes.slice(0, 50).map(n => ({ title: n.title || "", text: n.text })) } : undefined,
        byok: els.byokKey.value.trim()
          ? {
              apiKey: els.byokKey.value.trim(),
              // Gateway URL is sent only for OpenClaw, per request, never stored.
              ...(els.provider.value === "openclaw" ? { baseUrl: els.openclawBaseUrl.value.trim() } : {}),
            }
          : undefined,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (data.quota) renderQuota(data.quota);
    if (!response.ok) {
      throw new Error(data.error || `Request failed (HTTP ${response.status}).`);
    }
    task.status = "completed";
    task.result = data.result || "";
    task.provider = data.provider || null;
    task.model = data.model || null;
setStatus("Done ✓", false);
  } catch (err) {
    task.status = "failed";
    task.error = err.message || "Something went wrong.";
    setStatus(task.error, true);
  } finally {
    addToHistory(task);
    showTask(task);
    els.run.disabled = false;
    els.run.classList.remove("running");
    els.run.setAttribute("aria-label", "Run agent");
  }
}

// ---------------------------------------------------------------------------
// Explicit-send connectors (always confirm first)
// ---------------------------------------------------------------------------

async function sendToTelegram() {
  if (!currentTask || !(currentTask.result || "").trim()) {
    setStatus("Open a completed result first.", true);
    return;
  }
  const text = currentTask.result.slice(0, 4000);
  if (!window.confirm("Send this result to your Telegram chat now?")) return;
  try {
    const response = await apiFetch("/api/telegram", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true, text }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Telegram send failed.");
    setStatus("Sent to Telegram ✓", false);
  } catch (err) {
    setStatus(err.message, true);
  }
}

async function sendToWebhook() {
  if (!currentTask || !(currentTask.result || "").trim()) {
    setStatus("Open a completed result first.", true);
    return;
  }
  if (!window.confirm("Send this result as JSON to your configured webhook now?")) return;
  try {
    const response = await apiFetch("/api/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirm: true,
        task: {
          agent: currentTask.agent,
          provider: currentTask.provider,
          model: currentTask.model,
          prompt: currentTask.prompt,
          result: currentTask.result,
          createdAt: currentTask.createdAt,
        },
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Webhook send failed.");
    setStatus("Sent to webhook ✓", false);
  } catch (err) {
    setStatus(err.message, true);
  }
}

// ---------------------------------------------------------------------------
// Tools: GitHub, RSS, image
// ---------------------------------------------------------------------------

function toolActions(buttons) {
  const row = el("div", "tool-actions");
  buttons.forEach(([label, handler]) => {
    const button = el("button", "ghost-btn", label);
    button.type = "button";
    button.addEventListener("click", handler);
    row.appendChild(button);
  });
  return row;
}

function fillComposer(agent, text) {
  selectAgent(agent);
  els.prompt.value = text.slice(0, 8000);
  els.prompt.focus();
  els.prompt.scrollIntoView({ behavior: "smooth", block: "center" });
  setStatus("Ready.", false);
}

// Engineering Skills picker: fills the Coding composer with one of the
// 27 built-in Matt Pocock skill commands (MIT). The server adds only the
// selected skill's workflow to that request.
function populateEngineeringSkills() {
  const select = document.getElementById("engineering-skill");
  const entry = connectorsData && (connectorsData.connectors || []).find((c) => c.id === "engineering-skills");
  if (!select || !entry || !Array.isArray(entry.skills) || !entry.skills.length) return;
  select.textContent = "";
  for (const category of ["engineering", "productivity"]) {
    const group = document.createElement("optgroup");
    group.label = category === "engineering" ? "Engineering" : "Productivity";
    entry.skills.filter((skill) => skill.category === category).forEach((skill) => {
      const option = document.createElement("option");
      option.value = skill.command;
      option.textContent = skill.command;
      option.title = skill.description || "";
      group.appendChild(option);
    });
    select.appendChild(group);
  }
}
(function initEngineeringSkills() {
  const select = document.getElementById("engineering-skill");
  const button = document.getElementById("engineering-skill-use");
  if (!select || !button) return;
  button.addEventListener("click", () => {
    const command = select.value || "/ask-matt";
    const closeBtn = document.getElementById("drawer-close");
    if (closeBtn) closeBtn.click();
    setTimeout(() => fillComposer("coding", command + " "), 60);
  });
})();



async function fetchGithub() {
  const owner = els.githubOwner.value.trim();
  const repo = els.githubRepo.value.trim();
  if (!owner || !repo) {
    setToolStatus("Enter a GitHub owner and repository.", true);
    return;
  }
  els.githubFetch.disabled = true;
  setToolStatus("Fetching repository…", false);
  try {
    const response = await apiFetch(
      `/api/github?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "GitHub fetch failed.");

    const r = data.repository;
    const lines = [
      `${r.fullName}${r.private ? " (private)" : ""}`,
      r.description || "",
      `★ ${r.stars} · Forks ${r.forks} · Open issues+PRs ${r.openIssuesAndPulls} · Branch ${r.defaultBranch}` +
        `${r.language ? ` · ${r.language}` : ""}${r.license ? ` · Licence ${r.license}` : ""}`,
      "",
      `Open issues (${data.issues.length} shown):`,
      ...(data.issues.length
        ? data.issues.map((i) => `#${i.number} ${i.title} — ${i.url}`)
        : ["(none)"]),
      "",
      `Open pull requests (${data.pullRequests.length} shown):`,
      ...(data.pullRequests.length
        ? data.pullRequests.map((p) => `#${p.number} ${p.title}${p.draft ? " (draft)" : ""} — ${p.url}`)
        : ["(none)"]),
    ];
    const text = lines.join("\n");

    els.githubOutput.textContent = "";
    const pre = el("pre", "tool-pre", text);
    els.githubOutput.appendChild(pre);
    els.githubOutput.appendChild(
      toolActions([
        ["Use in Coding composer", () =>
          fillComposer("coding", `Analyse this GitHub repository and suggest next steps:\n\n${text}`)],
        ["Save to history", () => {
          const task = newTask("coding", `GitHub: ${r.fullName}`);
          task.status = "completed";
          task.result = text;
          addToHistory(task);
          setToolStatus("Saved to history ✓", false);
        }],
      ])
    );
    setToolStatus("Repository loaded ✓", false);
  } catch (err) {
    setToolStatus(err.message, true);
  } finally {
    els.githubFetch.disabled = false;
  }
}

async function fetchRss() {
  const url = els.rssUrl.value.trim();
  if (!url) {
    setToolStatus("Enter a feed URL.", true);
    return;
  }
  els.rssFetch.disabled = true;
  setToolStatus("Fetching feed…", false);
  try {
    const response = await apiFetch("/api/rss", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Feed fetch failed.");

    els.rssOutput.textContent = "";
    if (data.feedTitle) els.rssOutput.appendChild(el("p", "tool-title", data.feedTitle));
    const list = el("ul", "feed-list");
    data.items.forEach((item) => {
      const li = document.createElement("li");
      if (item.link) {
        li.appendChild(safeLink(item.link, item.title));
      } else {
        li.appendChild(el("span", "", item.title));
      }
      if (item.date) li.appendChild(el("small", "feed-date", ` — ${item.date}`));
      if (item.summary) li.appendChild(el("p", "feed-summary", item.summary));
      list.appendChild(li);
    });
    els.rssOutput.appendChild(list);

    const text =
      `${data.feedTitle || "Feed"} (${data.sourceUrl})\n\n` +
      data.items
        .map((item, i) => `${i + 1}. ${item.title}${item.link ? `\n${item.link}` : ""}${item.summary ? `\n${item.summary}` : ""}`)
        .join("\n\n");
    els.rssOutput.appendChild(
      toolActions([
        ["Use in Research composer", () =>
          fillComposer("research", `Summarise and analyse these feed items:\n\n${text}`)],
        ["Save to history", () => {
          const task = newTask("research", `RSS: ${data.feedTitle || data.sourceUrl}`);
          task.status = "completed";
          task.result = text;
          addToHistory(task);
          setToolStatus("Saved to history ✓", false);
        }],
      ])
    );
    setToolStatus(`Feed loaded: ${data.items.length} item(s) ✓`, false);
  } catch (err) {
    setToolStatus(err.message, true);
  } finally {
    els.rssFetch.disabled = false;
  }
}

async function generateImage() {
  const prompt = els.imagePrompt.value.trim();
  if (!prompt) {
    setToolStatus("Describe the image first.", true);
    return;
  }
  if (
    !window.confirm(
      "Generate this image now? It calls your configured image provider and may spend credits/points."
    )
  ) {
    return;
  }
  els.imageGenerate.disabled = true;
  setToolStatus("Generating image…", false);
  try {
    const response = await apiFetch("/api/image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true, prompt }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Image generation failed.");

    els.imageOutput.textContent = "";
    const img = document.createElement("img");
    img.className = "generated-image";
    img.alt = prompt;
    const imageUrl = String(data.image || "");
    if (!/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(imageUrl) &&
        !(() => { try { const u = new URL(imageUrl); return u.protocol === "https:" && !u.username && !u.password; } catch { return false; } })()) {
      throw new Error("The image provider returned an unusable image.");
    }
    img.src = imageUrl;
    img.referrerPolicy = "no-referrer";
    els.imageOutput.appendChild(img);
    els.imageOutput.appendChild(
      el("p", "connector-hint", `${data.provider} · ${data.model}`)
    );
    setToolStatus("Image generated ✓", false);
  } catch (err) {
    setToolStatus(err.message, true);
  } finally {
    els.imageGenerate.disabled = false;
  }
}


async function searchJellykit() {
  const query = els.jellykitQuery.value.trim();
  if (!query) { setToolStatus("Type what tool you need first.", true); return; }
  els.jellykitSearch.disabled = true;
  setToolStatus("Searching JellyKit…", false);
  try {
    const response = await apiFetch("/api/jellykit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "JellyKit search failed.");
    els.jellykitOutput.textContent = "";
    if (!data.tools || data.tools.length === 0) {
      els.jellykitOutput.appendChild(el("p", "connector-hint", "No tools found. Try other words."));
    } else {
      const list = el("ul", "feed-list");
      data.tools.forEach((tool) => {
        const li = document.createElement("li");
        li.appendChild(tool.url ? safeLink(tool.url, tool.name) : el("span", "", tool.name));
        if (tool.description) li.appendChild(el("p", "feed-summary", tool.description));
        list.appendChild(li);
      });
      els.jellykitOutput.appendChild(list);
    }
    setToolStatus("JellyKit results ✓", false);
  } catch (err) {
    setToolStatus(err.message, true);
  } finally {
    els.jellykitSearch.disabled = false;
  }
}

async function metricoolAction(action) {
  const buttons = [els.metricoolBrands, els.metricoolPosts, els.metricoolSchedule];
  // Per-user BYOK, per request only: never stored in localStorage/history.
  const payload = {
    action,
    token: els.metricoolToken.value.trim(),
    userId: els.metricoolUserId.value.trim(),
    blogId: els.metricoolBlogId.value.trim(),
  };
  if (!payload.token || !payload.userId || !payload.blogId) {
    setToolStatus("Enter your own Metricool token, userId and blogId first.", true);
    (!payload.token ? els.metricoolToken : !payload.userId ? els.metricoolUserId : els.metricoolBlogId).focus();
    return;
  }
  if (action === "schedule") {
    payload.text = els.metricoolText.value.trim();
    payload.dateTime = els.metricoolDatetime.value;
    payload.timezone = (Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Algiers");
    payload.networks = [els.metricoolNetwork.value];
    payload.autoPublish = els.metricoolAutopublish.checked;
    payload.confirm = els.metricoolConfirm.checked;
    if (!payload.text) { setToolStatus("Write the post text first.", true); return; }
    if (!payload.dateTime) { setToolStatus("Choose a date and time first.", true); return; }
    if (payload.autoPublish && !payload.confirm) {
      setToolStatus("Tick the confirm box to auto-publish, or untick auto-publish to save a draft.", true);
      return;
    }
  }
  buttons.forEach((b) => { b.disabled = true; });
  setToolStatus("Talking to Metricool…", false);
  try {
    const response = await apiFetch("/api/metricool", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Metricool request failed.");
    els.metricoolOutput.textContent = "";
    const lines = [];
    if (action === "brands") {
      lines.push(...(data.brands.length ? data.brands.map((b) => `• ${b.name}${b.id ? ` (${b.id})` : ""}`) : ["No brands found."]));
    } else if (action === "posts") {
      lines.push(...(data.posts.length
        ? data.posts.map((p) => `• ${p.date || ""} ${p.autoPublish ? "[auto-publish]" : "[draft]"} ${p.text}`)
        : ["No scheduled posts found."]));
    } else {
      lines.push(data.autoPublish ? "Scheduled — Metricool will auto-publish it ✓" : "Saved as draft in Metricool ✓");
    }
    els.metricoolOutput.appendChild(el("pre", "tool-pre", lines.join("\n")));
    setToolStatus("Metricool done ✓", false);
  } catch (err) {
    setToolStatus(err.message, true);
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
}

// ---------------------------------------------------------------------------
// Wire up events
// ---------------------------------------------------------------------------

els.cards.forEach((card) => {
  card.addEventListener("click", () => {
    selectAgent(card.dataset.agent);
    els.prompt.focus();
  });
});

els.pills.forEach((pill) => {
  pill.addEventListener("click", () => selectAgent(pill.dataset.agent));
});

// Quick starters only fill the composer — they never run automatically.
els.starters.forEach((starter) => {
  starter.addEventListener("click", () => {
    selectAgent(starter.dataset.agent);
    els.prompt.value = starter.dataset.prompt;
    els.prompt.focus();
    setStatus("Ready.", false);
  });
});

els.provider.addEventListener("change", updateProviderHint);
els.run.addEventListener("click", runAgent);
els.prompt.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") runAgent();
});

els.copyResult.addEventListener("click", () =>
  copyText(currentTask ? currentTask.result || currentTask.error || "" : "", els.copyResult)
);
els.sendTelegram.addEventListener("click", sendToTelegram);
els.sendWebhook.addEventListener("click", sendToWebhook);
els.closeResult.addEventListener("click", () => {
  els.resultPanel.hidden = true;
});

els.githubFetch.addEventListener("click", fetchGithub);
els.rssFetch.addEventListener("click", fetchRss);
els.imageGenerate.addEventListener("click", generateImage);
els.jellykitSearch.addEventListener("click", searchJellykit);
els.jellykitQuery.addEventListener("keydown", (event) => { if (event.key === "Enter") searchJellykit(); });

// ---------------------------------------------------------------------------
// Voice Studio: browser speech on the phone + optional per-user VoiceStudio
// server (BYOK). Languages come ONLY from the Nexus LANGUAGES list above
// (77) — no extra VoiceStudio languages are offered. Browser speech and
// recording run on the phone; microphone permission is asked only on tap.
// The server URL/token are sent per request only, never stored.
// ---------------------------------------------------------------------------

function voiceSpeechLang(code) {
  if (code === "darija") return "ar-DZ";
  return code;
}

function voiceStatus(message) {
  if (els.voiceOutput) els.voiceOutput.textContent = message || "";
}

function initVoiceStudio() {
  if (!els.voiceLanguage) return;
  // Exactly the Nexus languages, nothing more.
  LANGUAGES.forEach((language) => {
    const option = document.createElement("option");
    option.value = language.code;
    option.textContent = `${language.native} · ${language.english}`;
    els.voiceLanguage.appendChild(option);
  });
  els.voiceLanguage.value = "darija";

  let recognition = null;
  let recorder = null;
  let recordChunks = [];
  let recordStream = null;
  let recordUrl = "";
  let serverAudioUrl = "";

  function selectedLang() {
    return voiceSpeechLang(els.voiceLanguage.value || "darija");
  }

  function speak() {
    const text = els.voiceText.value.trim();
    if (!text) { voiceStatus("Write some text first. اكتب نص أولاً."); return; }
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      voiceStatus("Text-to-speech is not supported in this browser. النطق غير مدعوم في هذا المتصفح.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = selectedLang();
    utterance.rate = Number(els.voiceRate.value) || 1;
    utterance.pitch = Number(els.voicePitch.value) || 1;
    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const wanted = utterance.lang.toLowerCase();
    const match = voices.find((v) => v.lang && v.lang.toLowerCase() === wanted)
      || voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(wanted.split("-")[0]));
    if (match) utterance.voice = match;
    utterance.onend = () => voiceStatus("Done ✓");
    utterance.onerror = () => voiceStatus("Speech failed in this browser.");
    window.speechSynthesis.speak(utterance);
    voiceStatus(match ? `Speaking (${match.lang})…` : `Speaking (${utterance.lang}, default voice)…`);
  }

  function dictate() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      voiceStatus("Dictation is not supported in this browser. الإملاء غير مدعوم هنا — جرّب Chrome.");
      return;
    }
    if (recognition) { recognition.stop(); return; }
    recognition = new Recognition();
    recognition.lang = selectedLang();
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    els.voiceDictate.textContent = "Stop dictation · وقّف";
    voiceStatus("Listening… تكلّم درك");
    recognition.onresult = (event) => {
      const transcript = event.results && event.results[0] && event.results[0][0]
        ? event.results[0][0].transcript : "";
      if (transcript) {
        els.voiceText.value = (els.voiceText.value ? els.voiceText.value + " " : "") + transcript;
        voiceStatus("Dictated ✓ — send it to the task box if you want.");
      }
    };
    recognition.onerror = (event) => {
      voiceStatus(event && event.error === "not-allowed"
        ? "Microphone permission was denied. اسمح بالميكروفون باه يخدم الإملاء."
        : "Dictation failed in this browser.");
    };
    recognition.onend = () => {
      recognition = null;
      els.voiceDictate.textContent = "Dictate · إملاء";
    };
    try { recognition.start(); } catch { recognition = null; voiceStatus("Dictation could not start."); }
  }

  async function record() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      voiceStatus("Recording is not supported in this browser. التسجيل غير مدعوم هنا.");
      return;
    }
    try {
      recordStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      voiceStatus("Microphone permission was denied. اسمح بالميكروفون باه تسجّل.");
      return;
    }
    recordChunks = [];
    recorder = new MediaRecorder(recordStream);
    recorder.ondataavailable = (event) => { if (event.data && event.data.size) recordChunks.push(event.data); };
    recorder.onstop = () => {
      if (recordStream) recordStream.getTracks().forEach((track) => track.stop());
      recordStream = null;
      const blob = new Blob(recordChunks, { type: recorder.mimeType || "audio/webm" });
      if (recordUrl) URL.revokeObjectURL(recordUrl);
      recordUrl = URL.createObjectURL(blob);
      els.voiceAudio.src = recordUrl;
      els.voiceAudio.hidden = false;
      els.voiceRecordDownload.href = recordUrl;
      els.voiceRecordDownload.hidden = false;
      els.voiceRecord.disabled = false;
      els.voiceRecordStop.disabled = true;
      voiceStatus(`Recording ready (${Math.max(1, Math.round(blob.size / 1024))} KB) — play or download it.`);
      recorder = null;
    };
    recorder.start();
    els.voiceRecord.disabled = true;
    els.voiceRecordStop.disabled = false;
    voiceStatus("Recording… يسجّل درك");
  }

  async function voiceServer(action) {
    const baseUrl = els.voiceServerUrl.value.trim();
    if (!baseUrl) { voiceStatus("Enter your VoiceStudio server URL first."); return; }
    const payload = {
      action,
      baseUrl,
      token: els.voiceServerToken.value.trim() || undefined,
      language: els.voiceLanguage.value,
    };
    if (action === "speech") {
      payload.text = els.voiceText.value.trim();
      if (!payload.text) { voiceStatus("Write some text first. اكتب نص أولاً."); return; }
      payload.model = els.voiceServerModel.value.trim() || undefined;
      payload.voice = els.voiceServerVoice.value.trim() || undefined;
    }
    els.voiceServerHealth.disabled = true;
    els.voiceServerSpeak.disabled = true;
    voiceStatus(action === "health" ? "Checking your server…" : "Generating voice on your server…");
    try {
      const response = await apiFetch("/api/voicestudio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "VoiceStudio request failed.");
      if (action === "health") {
        const models = Array.isArray(data.models) && data.models.length ? data.models.join(", ") : "reachable";
        voiceStatus(`Server OK ✓ Models: ${models}`);
        return;
      }
      const binary = atob(data.audioBase64 || "");
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: data.contentType || "audio/mpeg" });
      if (serverAudioUrl) URL.revokeObjectURL(serverAudioUrl);
      serverAudioUrl = URL.createObjectURL(blob);
      els.voiceAudio.src = serverAudioUrl;
      els.voiceAudio.hidden = false;
      els.voiceServerDownload.href = serverAudioUrl;
      els.voiceServerDownload.download = `nexus-voice.${data.format || "mp3"}`;
      els.voiceServerDownload.hidden = false;
      voiceStatus("Voice ready ✓ — play or download it.");
    } catch (err) {
      voiceStatus(err.message || "VoiceStudio request failed.");
    } finally {
      els.voiceServerHealth.disabled = false;
      els.voiceServerSpeak.disabled = false;
    }
  }

  els.voiceSpeak.addEventListener("click", speak);
  els.voiceStop.addEventListener("click", () => {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    voiceStatus("Stopped.");
  });
  els.voiceDictate.addEventListener("click", dictate);
  els.voiceToComposer.addEventListener("click", () => {
    const text = els.voiceText.value.trim();
    if (!text) { voiceStatus("Nothing to send yet."); return; }
    els.prompt.value = text;
    els.prompt.focus();
    voiceStatus("Sent to the task box ✓");
  });
  els.voiceRecord.addEventListener("click", record);
  els.voiceRecordStop.addEventListener("click", () => { if (recorder) recorder.stop(); });
  els.voiceServerHealth.addEventListener("click", () => voiceServer("health"));
  els.voiceServerSpeak.addEventListener("click", () => voiceServer("speech"));
}

els.metricoolBrands.addEventListener("click", () => metricoolAction("brands"));
els.metricoolPosts.addEventListener("click", () => metricoolAction("posts"));
els.metricoolSchedule.addEventListener("click", () => metricoolAction("schedule"));

[els.historySearch, els.historyAgent, els.historyStatus].forEach((control) => {
  control.addEventListener("input", renderHistory);
  control.addEventListener("change", renderHistory);
});

els.authRegister.addEventListener("click", () => authAction("/api/auth/register"));
els.authLogin.addEventListener("click", () => authAction("/api/auth/login"));
els.authLogout.addEventListener("click", async () => { await apiFetch("/api/auth/logout", { method: "POST" }); await loadAccount(); });
if (els.memoryAdd) els.memoryAdd.addEventListener("click", addMemoryNote);
if (els.memoryEnabled) els.memoryEnabled.addEventListener("change", toggleMemory);
if (els.telegramBotConnect) els.telegramBotConnect.addEventListener("click", connectTelegramBot);
if (els.telegramBotDisconnect) els.telegramBotDisconnect.addEventListener("click", disconnectTelegramBot);
if (els.telegramBotNewCode) els.telegramBotNewCode.addEventListener("click", newTelegramLinkCode);
if (els.workflowAddStep) els.workflowAddStep.addEventListener("click", () => {
  if (els.workflowSteps.children.length >= 5) { workflowStatus("Max 5 steps per workflow."); return; }
  els.workflowSteps.appendChild(workflowStepRow({ agent: "chat", prompt: "" }));
  renumberWorkflowSteps();
});
if (els.workflowNew) els.workflowNew.addEventListener("click", newWorkflow);
if (els.workflowSave) els.workflowSave.addEventListener("click", saveWorkflow);
if (els.workflowRun) els.workflowRun.addEventListener("click", runWorkflow);
if (els.workflowTemplates) els.workflowTemplates.querySelectorAll("[data-workflow-template]").forEach((button) => {
  button.addEventListener("click", () => addWorkflowTemplate(button.dataset.workflowTemplate));
});
setWorkflowEditor("", null);
loadLocalMemory(); renderMemory();
selectAgent("chat");
initLanguages();
initVoiceStudio();
renderHistory();
loadAccount();
loadConnectors();

// Slide-out drawer (Account / Languages / Connectors / Tools / History)
(function initDrawer() {
  const toggle = document.getElementById("drawer-toggle");
  const drawer = document.getElementById("side-drawer");
  const backdrop = document.getElementById("drawer-backdrop");
  const closeBtn = document.getElementById("drawer-close");
  const head = document.getElementById("drawer-head");
  const body = document.getElementById("drawer-body");
  if (!toggle || !drawer || !backdrop || !closeBtn) return;
  let lastOpener = toggle;

  function openDrawer(targetId, opener) {
    lastOpener = opener || toggle;
    backdrop.hidden = false;
    requestAnimationFrame(() => backdrop.classList.add("show"));
    drawer.style.removeProperty("transform");
    drawer.classList.add("open");
    drawer.removeAttribute("inert");
    drawer.setAttribute("aria-hidden", "false");
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-label", "Close menu");
    document.body.classList.add("drawer-open");
    if (targetId) {
      const target = document.getElementById(targetId);
      if (target && target.tagName === "DETAILS") target.open = true;
      if (target && body) {
        setTimeout(() => {
          body.scrollTo({ top: Math.max(0, target.offsetTop - 10), behavior: "smooth" });
        }, 60);
      }
    }
    setTimeout(() => closeBtn.focus({ preventScroll: true }), 80);
  }
  function closeDrawer() {
    drawer.classList.remove("open");
    drawer.style.removeProperty("transform");
    backdrop.classList.remove("show");
    setTimeout(() => { backdrop.hidden = true; }, 320);
    drawer.setAttribute("aria-hidden", "true");
    drawer.setAttribute("inert", "");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open menu");
    document.body.classList.remove("drawer-open");
    if (lastOpener) lastOpener.focus({ preventScroll: true });
  }
  const isOpen = () => drawer.classList.contains("open");

  toggle.addEventListener("click", () => (isOpen() ? closeDrawer() : openDrawer(null, toggle)));
  closeBtn.addEventListener("click", closeDrawer);
  backdrop.addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isOpen()) closeDrawer();
  });
  document.querySelectorAll("[data-drawer-target]").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      openDrawer(link.getAttribute("data-drawer-target"), link);
    });
  });
  if (location.hash === "#account") {
    openDrawer(location.hash.slice(1), toggle);
  }

  // Drag the drawer head (or its left edge) to pull it closed, following the finger.
  let drag = null;
  function dragStart(event) {
    if (!isOpen() || event.target.closest("button")) return;
    drag = { x: event.clientX, t: Date.now(), dx: 0 };
    drawer.classList.add("dragging");
    if (event.pointerId !== undefined && event.currentTarget.setPointerCapture) {
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
    }
  }
  function dragMove(event) {
    if (!drag) return;
    drag.dx = Math.max(0, event.clientX - drag.x);
    drawer.style.setProperty("transform", `translateX(${drag.dx}px)`, "important");
  }
  function dragEnd() {
    if (!drag) return;
    const fast = drag.dx > 40 && Date.now() - drag.t < 260;
    const shouldClose = drag.dx > 90 || fast;
    drag = null;
    drawer.classList.remove("dragging");
    if (shouldClose) closeDrawer();
    else drawer.style.removeProperty("transform");
  }
  if (head) {
    head.addEventListener("pointerdown", dragStart);
    head.addEventListener("pointermove", dragMove);
    head.addEventListener("pointerup", dragEnd);
    head.addEventListener("pointercancel", dragEnd);
    head.addEventListener("lostpointercapture", dragEnd);
    window.addEventListener("pointerup", dragEnd);
    window.addEventListener("blur", dragEnd);
  }
  // Swipe in from the right screen edge to pull the drawer out.
  let edge = null;
  document.addEventListener("touchstart", (event) => {
    const touch = event.touches[0];
    if (!isOpen() && touch.clientX > window.innerWidth - 24) {
      edge = { x: touch.clientX, y: touch.clientY };
    }
  }, { passive: true });
  document.addEventListener("touchmove", (event) => {
    if (!edge) return;
    const touch = event.touches[0];
    if (edge.x - touch.clientX > 56 && Math.abs(touch.clientY - edge.y) < 60) {
      edge = null;
      openDrawer(null, toggle);
    }
  }, { passive: true });
  document.addEventListener("touchend", () => { edge = null; }, { passive: true });
})();

// Hero quick bar: select agent + go to composer
document.querySelectorAll("[data-hero-agent]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const card = document.querySelector(`.agent-card[data-agent="${btn.getAttribute("data-hero-agent")}"]`);
    if (card) card.click();
    const composer = document.getElementById("composer");
    if (composer) composer.scrollIntoView({ behavior: "smooth", block: "start" });
    const prompt = document.getElementById("prompt");
    if (prompt) setTimeout(() => prompt.focus({ preventScroll: true }), 450);
  });
});

// ---- Phone tools: client-side only, files never uploaded ----
// PHONE_TOOLS_PURE_START
const NexusPhoneTools = {
  dedupeLines: (t) => [...new Set(String(t).split(/\r?\n/))].join("\n"),
  sortLines: (t) => String(t).split(/\r?\n/).sort((a,b)=>a.localeCompare(b)).join("\n"),
  titleCase: (t) => String(t).toLowerCase().replace(/(^|\s)(\S)/g, (m,p,c)=>p+c.toUpperCase()),
  count: (t) => ({ words: (String(t).trim().match(/\S+/g)||[]).length, chars: String(t).length }),
  csvToJson: (t) => {
    const rows = String(t).trim().split(/\r?\n/).filter(Boolean).map(r=>r.split(",").map(c=>c.trim().replace(/^"|"$/g,"")));
    if (rows.length < 2) throw new Error("CSV needs a header row and at least one data row.");
    const [head, ...data] = rows;
    return JSON.stringify(data.map(r=>Object.fromEntries(head.map((h,i)=>[h, r[i] ?? ""]))), null, 2);
  },
  jsonToCsv: (t) => {
    const arr = JSON.parse(t);
    if (!Array.isArray(arr) || !arr.length || typeof arr[0] !== "object") throw new Error("JSON must be a non-empty array of objects.");
    const head = [...new Set(arr.flatMap(o=>Object.keys(o)))];
    const esc = (v) => { const s = v==null?"":String(v); return /[",\n]/.test(s) ? '"'+s.replace(/"/g,'""')+'"' : s; };
    return [head.join(","), ...arr.map(o=>head.map(h=>esc(o[h])).join(","))].join("\n");
  },
  b64Encode: (t) => btoa(unescape(encodeURIComponent(String(t)))),
  b64Decode: (t) => decodeURIComponent(escape(atob(String(t).trim()))),
  fmtSize: (n) => n < 1024 ? n+" B" : n < 1048576 ? (n/1024).toFixed(1)+" KB" : (n/1048576).toFixed(2)+" MB",
};
// PHONE_TOOLS_PURE_END
(() => {
  const $ = (id) => document.getElementById(id);
  const textEl = $("phone-text"); if (!textEl) return;
  const status = (m) => { $("phone-status").textContent = m; };
  const TEXT_CAP = 1048576, IMAGE_CAP = 15*1048576;
  const guard = (v) => { if (new Blob([v]).size > TEXT_CAP) throw new Error("Text too large (max 1 MB)."); return v; };
  const download = (blob, name) => { const a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),4000); };
  const updateCount = () => { const c=NexusPhoneTools.count(textEl.value); $("phone-count").textContent = c.words+" words · "+c.chars+" chars"; };
  textEl.addEventListener("input", updateCount); updateCount();
  document.querySelectorAll("[data-phone-act]").forEach((b)=>b.addEventListener("click",()=>{
    try {
      const v = guard(textEl.value), act = b.getAttribute("data-phone-act");
      if (act==="txt"||act==="md") { download(new Blob([v],{type:"text/plain;charset=utf-8"}), "nexus-note."+act); status("Downloaded."); }
      else if (act==="pdf") {
        const w = window.open("", "_blank"); if (!w) throw new Error("Popup blocked — allow popups to print/PDF.");
        const pre = w.document.createElement("pre"); pre.textContent = v;
        pre.style.cssText = "font:16px/1.6 sans-serif;white-space:pre-wrap;direction:auto;padding:24px";
        w.document.title = "Nexus document"; w.document.body.appendChild(pre); w.focus(); w.print();
      }
      else { textEl.value = act==="upper"?v.toUpperCase():act==="lower"?v.toLowerCase():act==="title"?NexusPhoneTools.titleCase(v):act==="dedupe"?NexusPhoneTools.dedupeLines(v):NexusPhoneTools.sortLines(v); updateCount(); status("Done."); }
    } catch(e){ status(e.message); }
  }));
  const dataEl = $("phone-data");
  document.querySelectorAll("[data-phone-data]").forEach((b)=>b.addEventListener("click",async()=>{
    try {
      const v = guard(dataEl.value), act = b.getAttribute("data-phone-data");
      if (act==="copy") { await navigator.clipboard.writeText(v); status("Copied."); return; }
      dataEl.value =
        act==="json-format" ? JSON.stringify(JSON.parse(v),null,2) :
        act==="json-minify" ? JSON.stringify(JSON.parse(v)) :
        act==="csv-json" ? NexusPhoneTools.csvToJson(v) :
        act==="json-csv" ? NexusPhoneTools.jsonToCsv(v) :
        act==="b64-enc" ? NexusPhoneTools.b64Encode(v) :
        act==="b64-dec" ? NexusPhoneTools.b64Decode(v) :
        act==="url-enc" ? encodeURIComponent(v) : decodeURIComponent(v);
      status("Done ✓");
    } catch(e){ status("Error: "+e.message); }
  }));
  $("phone-image-go").addEventListener("click", async () => {
    const out = $("phone-image-output"); out.textContent = "";
    try {
      const f = $("phone-image").files[0]; if (!f) throw new Error("Choose an image first.");
      if (f.size > IMAGE_CAP) throw new Error("Image too large (max 15 MB).");
      const bmp = await createImageBitmap(f);
      const maxW = Math.min(8000, Math.max(16, Number($("phone-image-width").value)||1080));
      const scale = Math.min(1, maxW / bmp.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bmp.width*scale); canvas.height = Math.round(bmp.height*scale);
      canvas.getContext("2d").drawImage(bmp,0,0,canvas.width,canvas.height);
      const type = $("phone-image-type").value;
      const blob = await new Promise(r=>canvas.toBlob(r,type,0.82));
      if (!blob) throw new Error("This browser cannot create that format.");
      const p=document.createElement("p");
      p.textContent = NexusPhoneTools.fmtSize(f.size)+" → "+NexusPhoneTools.fmtSize(blob.size)+" · "+canvas.width+"×"+canvas.height;
      const a=document.createElement("a"); a.href=URL.createObjectURL(blob);
      a.download="nexus-image."+(type==="image/webp"?"webp":"jpg"); a.textContent="Download compressed image"; a.className="ghost-btn";
      out.append(p,a); status("Done — image stayed on your phone.");
    } catch(e){ status("Error: "+e.message); }
  });
  $("phone-file").addEventListener("change", async () => {
    const out = $("phone-file-output"); out.textContent = "";
    try {
      const f = $("phone-file").files[0]; if (!f) return;
      if (f.size > 100*1048576) throw new Error("File too large for hashing (max 100 MB).");
      const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()))]
        .map(x=>x.toString(16).padStart(2,"0")).join("");
      const p=document.createElement("p");
      p.textContent = f.name+" · "+NexusPhoneTools.fmtSize(f.size)+" · "+(f.type||"unknown type")+"\nSHA-256: "+hash;
      out.appendChild(p); status("Done — file stayed on your phone.");
    } catch(e){ status("Error: "+e.message); }
  });
})();

// Code runner + live preview (Phase 4): user code runs ONLY inside a
// sandboxed iframe (sandbox="allow-scripts", opaque origin, no
// same-origin access) loading /sandbox.html, whose CSP blocks network.
// The parent validates postMessage source === that iframe's window.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var input = $("code-input"); if (!input) return;
  var modeEl = $("code-mode"), out = $("code-output"), wrap = $("code-frame-wrap");
  var CODE_CAP = 50000, OUT_CAP = 20000, TIMEOUT_MS = 3000;
  var frame = null, timer = null, outLen = 0, pending = null;
  var EXAMPLES = {
    hello: { mode: "js", code: "console.log('Hello from Nexus!');\nconsole.log('2 + 3 =', 2 + 3);" },
    loop: { mode: "js", code: "for (let i = 1; i <= 5; i++) console.log(i, i * i);" },
    page: { mode: "html", code: "<h1 style='color:#4da277'>Hello!</h1>\n<p>Edit me, then tap Run.</p>\n<button onclick=\"this.textContent='Clicked!'\">Tap me</button>" }
  };
  function appendOut(text) {
    if (outLen >= OUT_CAP) return;
    var t = String(text).slice(0, OUT_CAP - outLen);
    outLen += t.length + 1;
    out.textContent += t + "\n";
    if (outLen >= OUT_CAP) out.textContent += "[output truncated]\n";
  }
  function stop(note) {
    if (timer) { clearTimeout(timer); timer = null; }
    if (frame) { frame.remove(); frame = null; }
    pending = null;
    if (note) appendOut(note);
  }
  window.addEventListener("message", function (e) {
    if (!frame || e.source !== frame.contentWindow) return;
    var d = e.data;
    if (!d || d.nexusSandbox !== 1 || typeof d.kind !== "string") return;
    if (d.kind === "ready") {
      if (pending) { frame.contentWindow.postMessage(pending, "*"); pending = null; }
      return;
    }
    if (d.kind === "done") {
      if (modeEl.value === "js") { appendOut("[done]"); stop(); }
      return;
    }
    appendOut((d.kind === "error" ? "Error: " : "") + String(d.text || "").slice(0, OUT_CAP));
  });
  function run() {
    stop();
    out.textContent = ""; outLen = 0;
    var code = input.value.slice(0, CODE_CAP);
    if (!code.trim()) { appendOut("Write some code first."); return; }
    frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.className = "code-frame";
    frame.title = "Nexus code sandbox preview";
    frame.src = "/sandbox.html";
    pending = { nexusSandboxRun: 1, mode: modeEl.value, code: code };
    wrap.appendChild(frame);
    if (modeEl.value === "js") {
      timer = setTimeout(function () { stop("[stopped after 3s timeout]"); }, TIMEOUT_MS);
    }
  }
  $("code-run").addEventListener("click", run);
  $("code-stop").addEventListener("click", function () { stop("[stopped]"); });
  document.querySelectorAll("[data-code-example]").forEach(function (b) {
    b.addEventListener("click", function () {
      var ex = EXAMPLES[b.getAttribute("data-code-example")];
      if (!ex) return;
      modeEl.value = ex.mode; input.value = ex.code; run();
    });
  });
  $("code-copy").addEventListener("click", function () {
    if (navigator.clipboard) navigator.clipboard.writeText(input.value);
  });
  $("code-download").addEventListener("click", function () {
    var html = modeEl.value === "html";
    var blob = new Blob([input.value], { type: html ? "text/html" : "text/javascript" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = html ? "nexus-page.html" : "nexus-code.js";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  });
  window.NexusOpenInCode = function (code, lang) {
    modeEl.value = (lang === "html" || lang === "xml") ? "html" : "js";
    input.value = String(code).slice(0, CODE_CAP);
    var drawer = $("side-drawer"), toggle = $("drawer-toggle");
    if (drawer && toggle && !drawer.classList.contains("open")) toggle.click();
    var fold = $("code-tool").closest("details");
    if (fold) fold.open = true;
    $("code-tool").scrollIntoView({ behavior: "smooth", block: "start" });
  };
})();

/* Design System tool (Phase 5) — client-side only */
/* DS-LOGIC-START */
var NexusDS = (function () {
  var PRESETS = {
    "emerald-night": { primary: "#4da277", bg: "#0d1f16", surface: "#1a3a2a", text: "#eaf4ef", muted: "#aad2be",
      palette: { 100: "#eaf4ef", 200: "#cde5d9", 300: "#aad2be", 400: "#82bea0", 500: "#4da277", 600: "#3f8562", 700: "#31684c", 800: "#234b37", 900: "#173124" } },
    "algerian-green": { primary: "#3f8562", bg: "#0d1f16", surface: "#173124", text: "#eaf4ef", muted: "#aad2be" },
    "deep-forest": { primary: "#31684c", bg: "#0d1f16", surface: "#173124", text: "#eaf4ef", muted: "#aad2be" },
    "mint": { primary: "#3f8562", bg: "#eaf4ef", surface: "#ffffff", text: "#0d1f16", muted: "#31684c" }
  };
  function isHex(s) { return /^#[0-9a-fA-F]{6}$/.test(String(s || "").trim()); }
  function hexToRgb(hex) {
    var h = String(hex).replace("#", "");
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  function rgbToHex(r, g, b) {
    function c(v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? "0" : "") + v.toString(16); }
    return "#" + c(r) + c(g) + c(b);
  }
  function mix(hex, target, amt) {
    var a = hexToRgb(hex), b = hexToRgb(target);
    return rgbToHex(a.r + (b.r - a.r) * amt, a.g + (b.g - a.g) * amt, a.b + (b.b - a.b) * amt);
  }
  function shade(hex, step) {
    var t = { 100: ["#ffffff", .88], 200: ["#ffffff", .72], 300: ["#ffffff", .52], 400: ["#ffffff", .3],
      500: ["#ffffff", 0], 600: ["#000000", .18], 700: ["#000000", .36], 800: ["#000000", .54], 900: ["#000000", .7] }[step];
    return t ? mix(hex, t[0], t[1]) : hex;
  }
  function luminance(hex) {
    var c = hexToRgb(hex);
    function f(v) { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  function contrast(a, b) {
    var l1 = luminance(a), l2 = luminance(b);
    var hi = Math.max(l1, l2), lo = Math.min(l1, l2);
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
  }
  function buildTokens(presetName, primary) {
    var p = PRESETS[presetName] || PRESETS["emerald-night"];
    var base = isHex(primary) ? primary.toLowerCase() : p.primary;
    var palette = {};
    if (p.palette && base === p.primary) { palette = Object.assign({}, p.palette); }
    else [100,200,300,400,500,600,700,800,900].forEach(function (s) { palette[s] = shade(base, s); });
    return {
      preset: PRESETS[presetName] ? presetName : "emerald-night",
      color: { primary: base, palette: palette, bg: p.bg, surface: p.surface, text: p.text, muted: p.muted,
        onPrimary: contrast("#ffffff", base) >= contrast("#0d1f16", base) ? "#ffffff" : "#0d1f16" },
      font: { xs: "0.78rem", sm: "0.9rem", md: "1rem", lg: "1.25rem", xl: "1.56rem", "2xl": "1.95rem" },
      space: { 1: "4px", 2: "8px", 3: "12px", 4: "16px", 5: "24px", 6: "32px", 7: "48px", 8: "64px" },
      radius: { sm: "10px", md: "14px", lg: "22px", full: "999px" }
    };
  }
  function toCss(t) {
    var lines = [":root {"];
    lines.push("  --ds-color-primary: " + t.color.primary + ";");
    Object.keys(t.color.palette).forEach(function (k) { lines.push("  --ds-color-primary-" + k + ": " + t.color.palette[k] + ";"); });
    ["bg","surface","text","muted"].forEach(function (k) { lines.push("  --ds-color-" + k + ": " + t.color[k] + ";"); });
    lines.push("  --ds-color-on-primary: " + t.color.onPrimary + ";");
    Object.keys(t.font).forEach(function (k) { lines.push("  --ds-font-" + k + ": " + t.font[k] + ";"); });
    Object.keys(t.space).forEach(function (k) { lines.push("  --ds-space-" + k + ": " + t.space[k] + ";"); });
    Object.keys(t.radius).forEach(function (k) { lines.push("  --ds-radius-" + k + ": " + t.radius[k] + ";"); });
    lines.push("}");
    return lines.join("\n");
  }
  return { PRESETS: PRESETS, isHex: isHex, hexToRgb: hexToRgb, shade: shade,
    luminance: luminance, contrast: contrast, buildTokens: buildTokens, toCss: toCss };
})();
/* DS-LOGIC-END */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  if (!$("ds-tool")) return;
  var presetEl = $("ds-preset"), colorEl = $("ds-color"), hexEl = $("ds-hex");
  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function render() {
    if (!NexusDS.isHex(hexEl.value)) { $("ds-contrast").textContent = "Enter a hex color like #4da277"; return; }
    var t = NexusDS.buildTokens(presetEl.value, hexEl.value);
    colorEl.value = t.color.primary;
    var pal = $("ds-palette"); pal.textContent = "";
    Object.keys(t.color.palette).forEach(function (k) {
      var d = document.createElement("div"); d.className = "ds-swatch";
      d.style.background = t.color.palette[k];
      d.style.color = NexusDS.contrast("#ffffff", t.color.palette[k]) >= 4.5 ? "#ffffff" : "#111111";
      d.textContent = k + " " + t.color.palette[k];
      pal.appendChild(d);
    });
    var pv = $("ds-preview"); pv.textContent = "";
    pv.style.background = t.color.bg; pv.style.color = t.color.text;
    var btn = document.createElement("button"); btn.type = "button"; btn.textContent = "Primary button";
    btn.style.background = t.color.primary; btn.style.color = t.color.onPrimary; btn.style.border = "1px solid " + t.color.primary;
    var inp = document.createElement("input"); inp.value = "Input preview"; inp.setAttribute("aria-label", "Input preview");
    inp.style.background = t.color.surface; inp.style.color = t.color.text; inp.style.border = "1px solid " + t.color.muted;
    var card = document.createElement("div"); card.className = "ds-pv-card";
    card.style.background = t.color.surface; card.style.borderColor = t.color.muted;
    var strong = document.createElement("strong"); strong.textContent = "Card title";
    var small = document.createElement("div"); small.textContent = "Card text in muted color."; small.style.color = t.color.muted;
    card.appendChild(strong); card.appendChild(small);
    var chip = document.createElement("span"); chip.className = "ds-pv-chip"; chip.textContent = "Chip";
    chip.style.borderColor = t.color.primary; chip.style.color = t.color.text;
    pv.appendChild(btn); pv.appendChild(inp); pv.appendChild(card); pv.appendChild(chip);
    function aa(r) { return r >= 4.5 ? "AA ✓" : "AA ✗"; }
    var cText = NexusDS.contrast(t.color.text, t.color.bg);
    var cPrim = NexusDS.contrast(t.color.primary, t.color.bg);
    var cOn = NexusDS.contrast(t.color.onPrimary, t.color.primary);
    $("ds-contrast").textContent = "Contrast — text/bg " + cText + ":1 " + aa(cText) +
      " · primary/bg " + cPrim + ":1 " + aa(cPrim) + " · on-primary " + cOn + ":1 " + aa(cOn);
    $("ds-export").value = NexusDS.toCss(t);
    pv.dataset.json = JSON.stringify(t, null, 2);
  }
  presetEl.addEventListener("change", function () {
    hexEl.value = NexusDS.PRESETS[presetEl.value].primary; render();
  });
  colorEl.addEventListener("input", function () { hexEl.value = colorEl.value; render(); });
  hexEl.addEventListener("input", render);
  $("ds-copy-css").addEventListener("click", function () { if (navigator.clipboard) navigator.clipboard.writeText($("ds-export").value); });
  $("ds-copy-json").addEventListener("click", function () { if (navigator.clipboard) navigator.clipboard.writeText($("ds-preview").dataset.json || ""); });
  $("ds-download-css").addEventListener("click", function () { download("nexus-design-tokens.css", $("ds-export").value, "text/css"); });
  $("ds-download-json").addEventListener("click", function () { download("nexus-design-tokens.json", $("ds-preview").dataset.json || "{}", "application/json"); });
  render();
})();

// Schedules (Phase 7): CRUD + inbox via /api/schedules.
let schedulesData = [], scheduleInboxData = [], scheduleEditingId = null, scheduleTelegramReady = false;
function scheduleLoggedIn() { return Boolean(accountData && accountData.authenticated); }
function scheduleStatus(t) { const n = document.getElementById("schedule-status"); if (n) n.textContent = t; }
function scheduleWhen(iso) { try { return new Date(iso).toLocaleString(); } catch { return iso || ""; } }
async function schedulesApi(payload) {
  const r = await apiFetch("/api/schedules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Schedules request failed.");
  if (Array.isArray(data.schedules)) schedulesData = data.schedules;
  if (Array.isArray(data.inbox)) scheduleInboxData = data.inbox;
  scheduleTelegramReady = Boolean(data.telegramReady);
  return data;
}
function renderSchedules() {
  const list = document.getElementById("schedule-list");
  const inbox = document.getElementById("schedule-inbox");
  const wfSelect = document.getElementById("schedule-workflow");
  if (!list || !inbox) return;
  if (wfSelect && typeof workflows !== "undefined") {
    const cur = wfSelect.value;
    wfSelect.textContent = "";
    const none = document.createElement("option"); none.value = ""; none.textContent = "— prompt above —"; wfSelect.appendChild(none);
    workflows.forEach(w => { const o = document.createElement("option"); o.value = w.id; o.textContent = w.name; wfSelect.appendChild(o); });
    wfSelect.value = cur;
  }
  list.textContent = ""; inbox.textContent = "";
  if (!scheduleLoggedIn()) { scheduleStatus("Log in to use schedules — they belong to your account."); return; }
  if (!schedulesData.length) list.appendChild(el("li", "memory-empty", "No schedules yet. Create one below."));
  schedulesData.forEach(s => {
    const item = el("li", "workflow-item");
    item.appendChild(el("strong", "", (s.enabled ? "⏰ " : "⏸ ") + s.name));
    item.appendChild(el("p", "", `${s.frequency} ${s.time} ${s.timezone} · next: ${scheduleWhen(s.nextRun)}${s.lastStatus ? " · last: " + s.lastStatus : ""}`));
    item.appendChild(el("p", "", s.workflowId ? "Workflow run" : s.prompt));
    const actions = el("div", "workflow-item-actions");
    const run = el("button", "solid-btn", "Run now ▶"); run.type = "button";
    run.addEventListener("click", async () => {
      run.disabled = true; scheduleStatus("Running…");
      try { const d = await schedulesApi({ action: "run-now", id: s.id }); scheduleStatus("Run " + d.status + " ✓"); }
      catch (e) { scheduleStatus(e.message); }
      renderSchedules();
    });
    const toggle = el("button", "ghost-btn", s.enabled ? "Pause" : "Resume"); toggle.type = "button";
    toggle.addEventListener("click", async () => { try { await schedulesApi({ action: "toggle", id: s.id }); } catch (e) { scheduleStatus(e.message); } renderSchedules(); });
    const edit = el("button", "ghost-btn", "Edit"); edit.type = "button";
    edit.addEventListener("click", () => {
      scheduleEditingId = s.id;
      document.getElementById("schedule-name").value = s.name;
      document.getElementById("schedule-prompt").value = s.prompt || "";
      document.getElementById("schedule-workflow").value = s.workflowId || "";
      document.getElementById("schedule-input").value = s.input || "";
      document.getElementById("schedule-frequency").value = s.frequency;
      document.getElementById("schedule-weekday").value = String(s.weekday);
      document.getElementById("schedule-time").value = s.time;
      document.getElementById("schedule-timezone").value = s.timezone;
      document.getElementById("schedule-save").textContent = "Save changes";
      document.getElementById("schedule-cancel-edit").hidden = false;
      scheduleStatus(`Editing “${s.name}”.`);
    });
    const del = el("button", "ghost-btn", "Delete"); del.type = "button";
    del.addEventListener("click", async () => { try { await schedulesApi({ action: "delete", id: s.id }); } catch (e) { scheduleStatus(e.message); } renderSchedules(); });
    actions.append(run, toggle, edit, del);
    item.appendChild(actions);
    list.appendChild(item);
  });
  if (!scheduleInboxData.length) inbox.appendChild(el("li", "memory-empty", "No results yet."));
  scheduleInboxData.forEach(x => {
    const item = el("li", "workflow-item");
    item.appendChild(el("strong", "", (x.read ? "" : "● ") + x.name + " · " + x.status));
    item.appendChild(el("p", "", scheduleWhen(x.createdAt)));
    const body = el("p", "", x.result); body.setAttribute("dir", "auto");
    item.appendChild(body);
    const actions = el("div", "workflow-item-actions");
    if (!x.read) {
      const read = el("button", "ghost-btn", "Mark read"); read.type = "button";
      read.addEventListener("click", async () => { try { await schedulesApi({ action: "inbox-read", id: x.id }); } catch {} renderSchedules(); });
      actions.appendChild(read);
    }
    const del = el("button", "ghost-btn", "Delete"); del.type = "button";
    del.addEventListener("click", async () => { try { await schedulesApi({ action: "inbox-delete", id: x.id }); } catch {} renderSchedules(); });
    actions.appendChild(del);
    item.appendChild(actions);
    inbox.appendChild(item);
  });
  scheduleStatus(`${schedulesData.length}/10 schedules · Telegram bot ${scheduleTelegramReady ? "linked ✓" : "not linked — runs will be skipped until you connect it below"}`);
}
async function loadSchedules() {
  if (!scheduleLoggedIn()) { schedulesData = []; scheduleInboxData = []; renderSchedules(); return; }
  try { await schedulesApi({ action: "list" }); } catch (e) { scheduleStatus(e.message); }
  renderSchedules();
}
(function initSchedules() {
  const save = document.getElementById("schedule-save");
  if (!save) return;
  const tz = document.getElementById("schedule-timezone");
  try { tz.value = Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Algiers"; } catch { tz.value = "Africa/Algiers"; }
  document.getElementById("schedule-cancel-edit").addEventListener("click", () => {
    scheduleEditingId = null; save.textContent = "Save schedule · احفظ";
    document.getElementById("schedule-cancel-edit").hidden = true;
  });
  document.getElementById("schedule-inbox-clear").addEventListener("click", async () => {
    try { await schedulesApi({ action: "inbox-clear" }); } catch (e) { scheduleStatus(e.message); }
    renderSchedules();
  });
  save.addEventListener("click", async () => {
    if (!scheduleLoggedIn()) { scheduleStatus("Log in first to save schedules."); return; }
    const payload = {
      name: document.getElementById("schedule-name").value.trim(),
      prompt: document.getElementById("schedule-prompt").value.trim(),
      workflowId: document.getElementById("schedule-workflow").value || null,
      input: document.getElementById("schedule-input").value.trim(),
      frequency: document.getElementById("schedule-frequency").value,
      weekday: Number(document.getElementById("schedule-weekday").value),
      time: document.getElementById("schedule-time").value,
      timezone: tz.value.trim(),
      enabled: true,
    };
    if (payload.workflowId) payload.prompt = "";
    try {
      await schedulesApi(scheduleEditingId ? { action: "update", id: scheduleEditingId, ...payload } : { action: "create", ...payload });
      scheduleEditingId = null; save.textContent = "Save schedule · احفظ";
      document.getElementById("schedule-cancel-edit").hidden = true;
      scheduleStatus("Schedule saved ✓");
    } catch (e) { scheduleStatus(e.message); }
    renderSchedules();
  });
})();

/* fennec1 homepage composer: Try the demo scroll, Cmd/Ctrl+K, +, attach,
   image and mic are all wired; the green send circle is Run agent (#run). */
(function initExactComposer() {
  var prompt = document.getElementById("prompt");
  var composer = document.getElementById("composer");
  if (!prompt || !composer) return;
  function goComposer() {
    composer.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(function () { prompt.focus({ preventScroll: true }); }, 420);
  }
  document.querySelectorAll("[data-scroll-composer]").forEach(function (link) {
    link.addEventListener("click", function (event) { event.preventDefault(); goComposer(); });
  });
  document.addEventListener("keydown", function (event) {
    if ((event.metaKey || event.ctrlKey) && String(event.key).toLowerCase() === "k") {
      event.preventDefault(); goComposer();
    }
  });
  function newTask() {
    prompt.value = "";
    var preview = document.getElementById("composer-image-preview");
    if (preview) { preview.hidden = true; preview.removeAttribute("src"); }
    setStatus("", false);
    goComposer();
  }
  ["composer-new", "composer-plus"].forEach(function (id) {
    var btn = document.getElementById(id);
    if (btn) btn.addEventListener("click", newTask);
  });
  var fileInput = document.getElementById("composer-file");
  var attachBtn = document.getElementById("composer-attach");
  if (attachBtn && fileInput) {
    attachBtn.addEventListener("click", function () { fileInput.click(); });
    fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      fileInput.value = "";
      if (!file) return;
      if (file.size > 200000) { setStatus("That file is too big (max 200 KB of text).", true); return; }
      file.text().then(function (text) {
        var addition = "\n\n--- " + file.name + " ---\n" + text.slice(0, 6000);
        prompt.value = (prompt.value + addition).slice(0, 8000);
        setStatus("Attached " + file.name + " to your task.", false);
        prompt.focus();
      }).catch(function () { setStatus("Could not read that file.", true); });
    });
  }
  var imageInput = document.getElementById("composer-image");
  var imageBtn = document.getElementById("composer-image-btn");
  var imagePreview = document.getElementById("composer-image-preview");
  if (imageBtn && imageInput) {
    imageBtn.addEventListener("click", function () { imageInput.click(); });
    imageInput.addEventListener("change", function () {
      var file = imageInput.files && imageInput.files[0];
      imageInput.value = "";
      if (!file) return;
      if (imagePreview) {
        imagePreview.src = URL.createObjectURL(file);
        imagePreview.hidden = false;
      }
      if (!prompt.value.trim()) prompt.value = "Describe this image (" + file.name + ") and tell me what you see: ";
      setStatus("Image attached here on your phone — describe what to do with it; the image itself is not sent.", false);
      prompt.focus();
    });
  }
  var micBtn = document.getElementById("composer-mic");
  if (micBtn) {
    micBtn.addEventListener("click", function () {
      var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Recognition) {
        setStatus("Dictation is not supported in this browser — try Voice Studio in the menu.", true);
        return;
      }
      var recognition = new Recognition();
      recognition.lang = "ar-DZ";
      recognition.interimResults = false;
      micBtn.classList.add("recording");
      micBtn.setAttribute("aria-label", "Listening… tap again to stop");
      setStatus("Listening… speak now.", false);
      recognition.onresult = function (event) {
        var text = "";
        for (var i = 0; i < event.results.length; i++) text += event.results[i][0].transcript;
        prompt.value = (prompt.value ? prompt.value.replace(/\s+$/, "") + " " : "") + text.trim();
        setStatus("", false);
        prompt.focus();
      };
      recognition.onerror = function () { setStatus("Dictation stopped — check microphone permission.", true); };
      recognition.onend = function () {
        micBtn.classList.remove("recording");
        micBtn.setAttribute("aria-label", "Dictate with microphone");
      };
      try { recognition.start(); } catch (e) { recognition.onend(); }
    });
  }
})();

/* Theme switcher: Dark / Light / System (persisted, system follows OS live) */
(function initTheme(){
  var KEY="nexus-ai-theme";
  var mq=window.matchMedia("(prefers-color-scheme: dark)");
  function pref(){var p=document.documentElement.dataset.themePref;return (p==="dark"||p==="light"||p==="system")?p:"system";}
  function apply(p){
    document.documentElement.dataset.themePref=p;
    document.documentElement.dataset.theme=p==="system"?(mq.matches?"dark":"light"):p;
    document.querySelectorAll("[data-theme-pref]").forEach(function(b){b.setAttribute("aria-pressed",String(b.dataset.themePref===p));});
  }
  document.querySelectorAll("[data-theme-pref]").forEach(function(b){
    b.addEventListener("click",function(){
      try{localStorage.setItem(KEY,b.dataset.themePref);}catch(e){}
      apply(b.dataset.themePref);
    });
  });
  if(mq.addEventListener)mq.addEventListener("change",function(){if(pref()==="system")apply("system");});
  apply(pref());
})();

(function initAccountControls() {
  const box = document.getElementById("account-controls");
  if (!box) return;
  const current = document.getElementById("account-current-password");
  const next = document.getElementById("account-new-password");
  async function accountAction(action, extra) {
    els.authStatus.textContent = "Working…";
    try {
      const response = await apiFetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, password: current.value, newPassword: next.value, ...(extra || {}) }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Account action failed.");
      if (data.csrfToken) csrfToken = data.csrfToken;
      current.value = ""; next.value = "";
      if (action === "export") {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "nexus-ai-account-export.json";
        link.click();
        URL.revokeObjectURL(link.href);
        els.authStatus.textContent = "Export downloaded ✓";
      } else if (action === "delete") {
        els.authStatus.textContent = "Account deleted.";
        await loadAccount();
      } else {
        els.authStatus.textContent = data.message || "Done ✓";
      }
    } catch (err) { els.authStatus.textContent = err.message; }
  }
  document.getElementById("account-change-password").addEventListener("click", () => accountAction("change-password"));
  document.getElementById("account-revoke-sessions").addEventListener("click", () => accountAction("revoke-sessions"));
  document.getElementById("account-export").addEventListener("click", () => accountAction("export"));
  document.getElementById("account-delete").addEventListener("click", () => {
    if (window.confirm("Delete your Nexus AI account and its saved data? This cannot be undone.")) accountAction("delete");
  });
})();
