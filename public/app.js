"use strict";

/**
 * Nexus AI frontend (v0.3.0).
 * History lives in this browser's localStorage only (never keys/tokens).
 * BYOK secrets the user types (provider key, OpenClaw gateway token + URL,
 * Metricool token/ids) are sent per request only and never stored. Telegram/webhook/image actions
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
  toolStatus: document.getElementById("tool-status"),
  historySearch: document.getElementById("history-search"),
  historyAgent: document.getElementById("history-agent"),
  historyStatus: document.getElementById("history-status"),
  historyEmpty: document.getElementById("history-empty"),
  historyList: document.getElementById("history-list"),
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
    els.headerAccount.setAttribute("aria-label", "Sign in");
    els.headerAccount.classList.remove("signed-in");
    const dn=document.getElementById("drawer-account-name"); if(dn) dn.textContent="Guest";
    return;
  }
  const prefix = email.split("@")[0] || email;
  const short = prefix.length > 10 ? prefix.slice(0, 10) + "\u2026" : prefix;
  const initial = (prefix.match(/[\p{L}\p{N}]/u) || ["?"])[0].toUpperCase();
  els.headerAvatar.textContent = initial;
  els.headerAvatar.hidden = false;
  els.headerAccountLabel.textContent = short;
  els.headerAccount.setAttribute("aria-label", "Signed in as " + email);
  els.headerAccount.classList.add("signed-in");
  const dn=document.getElementById("drawer-account-name"); if(dn) dn.textContent=short;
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
    renderHeaderAccount(); renderQuota(accountData.quota);
  } catch { accountData = null; renderHeaderAccount(); els.accountStatus.hidden = false; els.accountStatus.textContent = "Unavailable."; }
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
  const short = { "GitHub (read-only)": "GitHub", "RSS / Atom reader": "RSS / Atom", "Image generation": "Image", "Custom (AI_*)": "Custom", "Ollama (local)": "Ollama" };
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
  els.run.textContent = "Running…";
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
    els.run.textContent = "Run agent";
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
selectAgent("chat");
initLanguages();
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
