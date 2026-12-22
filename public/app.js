"use strict";

/**
 * Nexus AI frontend.
 * History lives in this browser's localStorage only — nothing is stored
 * on the server. The AI API key never reaches the browser; runs go
 * through the server proxy at POST /api/chat.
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
  closeResult: document.getElementById("close-result"),
  historySearch: document.getElementById("history-search"),
  historyAgent: document.getElementById("history-agent"),
  historyStatus: document.getElementById("history-status"),
  historyEmpty: document.getElementById("history-empty"),
  historyList: document.getElementById("history-list"),
};

let selectedAgent = "chat";
let currentResultText = "";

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
    card.classList.toggle("selected", card.dataset.agent === agent);
  });
  els.pills.forEach((pill) => {
    pill.classList.toggle("selected", pill.dataset.agent === agent);
  });
}

function setStatus(message, isError) {
  els.runStatus.textContent = message || "";
  els.runStatus.classList.toggle("error", Boolean(isError));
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

/**
 * Render a result safely: text is inserted with textContent (never
 * innerHTML), and fenced code blocks become copyable <pre> blocks.
 */
function renderResult(text) {
  els.resultBody.textContent = "";
  const parts = String(text).split(/```(\w*)\n?([\s\S]*?)```/g);
  // split with capture groups yields: [text, lang, code, text, lang, code, ...]
  for (let i = 0; i < parts.length; i += 3) {
    const plain = parts[i];
    if (plain && plain.trim()) {
      plain
        .split(/\n{2,}/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean)
        .forEach((paragraph) => {
          const p = document.createElement("p");
          p.textContent = paragraph;
          els.resultBody.appendChild(p);
        });
    }
    const code = parts[i + 2];
    if (typeof code === "string") {
      const wrapper = document.createElement("div");
      wrapper.className = "code-block";
      const pre = document.createElement("pre");
      const codeEl = document.createElement("code");
      codeEl.textContent = code.replace(/\n$/, "");
      pre.appendChild(codeEl);
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "code-copy";
      copyBtn.textContent = "Copy code";
      copyBtn.addEventListener("click", () => copyText(codeEl.textContent, copyBtn));
      wrapper.appendChild(pre);
      wrapper.appendChild(copyBtn);
      els.resultBody.appendChild(wrapper);
    }
  }
}

function showTask(task) {
  currentResultText = task.result || task.error || "";
  els.resultTitle.textContent = `${AGENT_NAMES[task.agent] || task.agent} — ${task.status}`;
  els.resultPrompt.textContent = task.prompt;
  renderResult(currentResultText);
  els.resultPanel.hidden = false;
  els.resultPanel.scrollIntoView({ behavior: "smooth", block: "start" });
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
    const item = document.createElement("li");
    item.className = "history-item";

    const main = document.createElement("button");
    main.type = "button";
    main.className = "history-main";
    main.title = "Open task";

    const meta = document.createElement("div");
    meta.className = "history-meta";
    const date = new Date(task.createdAt);
    meta.textContent = `${AGENT_NAMES[task.agent] || task.agent} · ${date.toLocaleString()} `;
    const chip = document.createElement("span");
    chip.className = `status-chip status-${task.status}`;
    chip.textContent = task.status;
    meta.appendChild(chip);

    const promptLine = document.createElement("p");
    promptLine.className = "history-prompt";
    promptLine.setAttribute("dir", "auto");
    promptLine.textContent = task.prompt;

    main.appendChild(meta);
    main.appendChild(promptLine);
    main.addEventListener("click", () => showTask(task));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "delete-btn";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", () => {
      if (!window.confirm("Delete this saved task?")) return;
      history = history.filter((entry) => entry.id !== task.id);
      saveHistory(history);
      renderHistory();
      renderStats();
    });

    item.appendChild(main);
    item.appendChild(deleteBtn);
    els.historyList.appendChild(item);
  });

  renderStats();
}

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

  const task = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    agent: selectedAgent,
    prompt,
    result: "",
    error: "",
    status: "failed",
    createdAt: new Date().toISOString(),
  };

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agent: selectedAgent, prompt }),
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || `Request failed (HTTP ${response.status}).`);
    }

    task.status = "completed";
    task.result = data.result || "";
    setStatus("Done. Result saved to history.", false);
  } catch (err) {
    task.status = "failed";
    task.error = err.message || "Something went wrong.";
    setStatus(task.error, true);
  } finally {
    history.unshift(task);
    saveHistory(history);
    renderHistory();
    showTask(task);
    els.run.disabled = false;
    els.run.textContent = "Run agent";
  }
}

async function checkConfig() {
  try {
    const response = await fetch("/api/health");
    const data = await response.json();
    if (data && data.aiConfigured === false) {
      els.configNotice.hidden = false;
      els.configNotice.textContent =
        "⚠ The server has no AI_API_KEY configured yet, so agent runs will fail with a clear error. " +
        "Set AI_API_KEY (see README.md) and restart the server. Browsing the UI costs nothing.";
    }
  } catch {
    // Health check is best-effort only.
  }
}

// ----- Wire up events -----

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

els.run.addEventListener("click", runAgent);
els.prompt.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    runAgent();
  }
});

els.copyResult.addEventListener("click", () => copyText(currentResultText, els.copyResult));
els.closeResult.addEventListener("click", () => {
  els.resultPanel.hidden = true;
});

[els.historySearch, els.historyAgent, els.historyStatus].forEach((control) => {
  control.addEventListener("input", renderHistory);
  control.addEventListener("change", renderHistory);
});

selectAgent("chat");
renderHistory();
checkConfig();
