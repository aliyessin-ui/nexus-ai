"use strict";

/**
 * Nexus AI frontend (v0.2.0).
 * History lives in this browser's localStorage only. API keys never reach
 * the browser: agent runs, search, GitHub, Telegram, webhook, RSS and image
 * requests all go through the server proxy. Telegram/webhook/image actions
 * always ask for explicit confirmation first.
 */

const AGENT_NAMES = {
  research: "Research Agent",
  chat: "AI Chat",
  automation: "Automation",
  coding: "Coding Agent",
};

const STORAGE_KEY = "nexus-ai-history-v1";

const els = {
  cards: Array.from(document.querySelectorAll(".agent-card")),
  pills: Array.from(document.querySelectorAll(".pill")),
  starters: Array.from(document.querySelectorAll(".starter")),
  provider: document.getElementById("provider"),
  model: document.getElementById("model"),
  searchProvider: document.getElementById("search-provider"),
  providerHint: document.getElementById("provider-hint"),
  prompt: document.getElementById("prompt"),
  run: document.getElementById("run"),
  runStatus: document.getElementById("run-status"),
  configNotice: document.getElementById("config-notice"),
  statCompleted: document.getElementById("stat-completed"),
  statSaved: document.getElementById("stat-saved"),
  resultPanel: document.getElementById("result-panel"),
  resultTitle: document.getElementById("result-title"),
  resultPrompt: document.getElementById("result-prompt"),
  resultBody: document.getElementById("result-body"),
  copyResult: document.getElementById("copy-result"),
  sendTelegram: document.getElementById("send-telegram"),
  sendWebhook: document.getElementById("send-webhook"),
  closeResult: document.getElementById("close-result"),
  connectorsList: document.getElementById("connectors-list"),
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
  toolStatus: document.getElementById("tool-status"),
  historySearch: document.getElementById("history-search"),
  historyAgent: document.getElementById("history-agent"),
  historyStatus: document.getElementById("history-status"),
  historyEmpty: document.getElementById("history-empty"),
  historyList: document.getElementById("history-list"),
};

let selectedAgent = "chat";
let currentTask = null;
let connectorsData = null;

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
  els.cards.forEach((card) => card.classList.toggle("selected", card.dataset.agent === agent));
  els.pills.forEach((pill) => pill.classList.toggle("selected", pill.dataset.agent === agent));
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

function safeLink(url, text) {
  const link = document.createElement("a");
  link.href = url;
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

function renderStats() {
  els.statSaved.textContent = String(history.length);
  els.statCompleted.textContent = String(
    history.filter((task) => task.status === "completed").length
  );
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
  els.historyEmpty.textContent =
    history.length === 0
      ? "No tasks yet. Pick an agent, write a task, and tap Run."
      : "No tasks match your search/filter.";

  visible.forEach((task) => {
    const item = el("li", "history-item");
    const main = el("button", "history-main");
    main.type = "button";
    main.title = "Open task";

    const meta = el("div", "history-meta");
    const date = new Date(task.createdAt);
    meta.textContent = `${AGENT_NAMES[task.agent] || task.agent} · ${date.toLocaleString()} `;
    const chip = el("span", `status-chip status-${task.status}`, task.status);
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

  renderStats();
}

// ---------------------------------------------------------------------------
// Connectors dashboard + provider picker
// ---------------------------------------------------------------------------

function connectorCard(title, configured, envVars, hint) {
  const card = el("div", "connector-card");
  const head = el("div", "connector-head");
  head.appendChild(el("strong", "", title));
  const chip = el(
    "span",
    `status-chip ${configured ? "status-completed" : "status-failed"}`,
    configured ? "configured" : "not configured"
  );
  head.appendChild(chip);
  card.appendChild(head);
  if (envVars && envVars.length) {
    card.appendChild(el("p", "connector-env", envVars.join(" · ")));
  }
  if (hint) card.appendChild(el("p", "connector-hint", hint));
  return card;
}

function updateProviderHint() {
  if (!connectorsData) return;
  const provider = connectorsData.providers.find((p) => p.id === els.provider.value);
  if (!provider) {
    els.providerHint.textContent = "";
    return;
  }
  els.model.placeholder = provider.defaultModel
    ? `Default: ${provider.defaultModel}`
    : "Model id";
  els.providerHint.textContent = provider.configured
    ? `${provider.label} is configured. Leave the model blank to use ${provider.defaultModel || "the server default"}.`
    : `${provider.label} is not configured. ${provider.hint}`;
}

async function loadConnectors() {
  try {
    const response = await fetch("/api/connectors");
    if (!response.ok) throw new Error("connectors unavailable");
    connectorsData = await response.json();
  } catch {
    els.configNotice.hidden = false;
    els.configNotice.textContent = "⚠ Could not load connector status from the server.";
    return;
  }

  // Provider picker: unconfigured providers stay visible but disabled.
  els.provider.textContent = "";
  let firstConfigured = null;
  connectorsData.providers.forEach((provider) => {
    const option = document.createElement("option");
    option.value = provider.id;
    option.textContent = provider.configured
      ? provider.label
      : `${provider.label} (not configured)`;
    option.disabled = !provider.configured;
    els.provider.appendChild(option);
    if (provider.configured && !firstConfigured) firstConfigured = provider.id;
  });
  if (firstConfigured) els.provider.value = firstConfigured;
  updateProviderHint();

  // Search picker: disable unconfigured search providers.
  connectorsData.search.forEach((search) => {
    const option = els.searchProvider.querySelector(`option[value="${search.id}"]`);
    if (option && !search.configured) {
      option.disabled = true;
      option.textContent = `${search.label} (not configured)`;
    }
  });

  if (!firstConfigured) {
    els.configNotice.hidden = false;
    els.configNotice.textContent =
      "⚠ No AI provider is configured on the server yet, so agent runs will fail with a clear error. " +
      "Set POE_API_KEY, OPENAI_API_KEY, AI_API_KEY or OLLAMA_MODEL (see README.md) and restart. " +
      "Browsing the UI costs nothing.";
  }

  // Dashboard cards: AI providers, search, then the rest.
  els.connectorsList.textContent = "";
  connectorsData.providers.forEach((provider) => {
    const vars = [provider.keyEnv, provider.modelEnv, provider.baseEnv].filter(Boolean);
    els.connectorsList.appendChild(
      connectorCard(`AI · ${provider.label}`, provider.configured, vars, provider.hint)
    );
  });
  connectorsData.search.forEach((search) => {
    els.connectorsList.appendChild(
      connectorCard(`Search · ${search.label}`, search.configured, [search.keyEnv], search.hint)
    );
  });
  connectorsData.connectors.forEach((connector) => {
    els.connectorsList.appendChild(
      connectorCard(connector.label, connector.configured, connector.envVars, connector.hint)
    );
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

  els.run.disabled = true;
  els.run.textContent = "Running…";
  setStatus(`${AGENT_NAMES[selectedAgent]} is working…`, false);

  const task = newTask(selectedAgent, prompt);
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agent: selectedAgent,
        prompt,
        provider: els.provider.value || undefined,
        model: els.model.value.trim() || undefined,
        searchProvider: els.searchProvider.value,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Request failed (HTTP ${response.status}).`);
    }
    task.status = "completed";
    task.result = data.result || "";
    task.provider = data.provider || null;
    task.model = data.model || null;
    setStatus(
      data.searchProvider
        ? `Done with live ${data.searchProvider} search. Result saved to history.`
        : "Done. Result saved to history.",
      false
    );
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
    const response = await fetch("/api/telegram", {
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
    const response = await fetch("/api/webhook", {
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
  setStatus("Added to the composer. Edit it if you like, then tap Run agent.", false);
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
    const response = await fetch(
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
    const response = await fetch("/api/rss", {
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
    const response = await fetch("/api/image", {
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
    img.src = data.image;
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
    setStatus("Starter added. Edit it if you like, then tap Run agent.", false);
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

[els.historySearch, els.historyAgent, els.historyStatus].forEach((control) => {
  control.addEventListener("input", renderHistory);
  control.addEventListener("change", renderHistory);
});

selectAgent("chat");
renderHistory();
loadConnectors();
