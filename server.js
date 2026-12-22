"use strict";

/**
 * Nexus AI — standalone open-source server.
 *
 * Zero dependencies: only Node.js 18+ built-ins (http, fs, path, fetch).
 *
 * Configuration is read from environment variables only:
 *   AI_API_KEY   (required) API key for your AI provider. Never commit it.
 *   AI_BASE_URL  (optional) OpenAI-compatible base URL.
 *                           Default: https://api.poe.com/v1
 *   AI_MODEL     (optional) Model id to call. Default: assistant
 *                           (a Poe model id; change it for other providers).
 *   PORT         (optional) Port to listen on. Default: 3000.
 *
 * The API key stays on the server. It is never sent to the browser,
 * and prompts/keys are never written to the logs.
 */

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT) || 3000;
const AI_API_KEY = process.env.AI_API_KEY || "";
const AI_BASE_URL = (process.env.AI_BASE_URL || "https://api.poe.com/v1").replace(/\/+$/, "");
const AI_MODEL = process.env.AI_MODEL || "assistant";

const PUBLIC_DIR = path.join(__dirname, "public");
const MAX_BODY_BYTES = 64 * 1024; // 64 KB request body limit
const MAX_PROMPT_CHARS = 8000;
const UPSTREAM_TIMEOUT_MS = 60_000;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const LANGUAGE_RULE =
  "Reply in the same language the user wrote in. The user may write in " +
  "Algerian Arabic dialect, Modern Standard Arabic, French, or English. " +
  "If they mix languages, mirror their mix naturally.";

const AGENT_PROMPTS = {
  research: [
    "You are the Research Agent inside Nexus AI. Your job is research and analysis (البحث والتحليل).",
    LANGUAGE_RULE,
    "IMPORTANT HONESTY RULE: live web search is NOT configured in this deployment. " +
      "You cannot browse the web and you do not have today's live data. " +
      "Say this clearly near the start of your answer, in the user's language, " +
      "whenever the question depends on current or verifiable facts.",
    "NEVER fabricate sources, citations, statistics, quotes, or URLs. " +
      "Do not invent links. If you mention something from your training knowledge, " +
      "label it as general knowledge that should be verified.",
    "Structure your answer as: (1) a short direct summary, (2) analysis of what is " +
      "known and what is uncertain, (3) the key questions that still need checking, " +
      "and (4) suggested search queries the user can run to verify the facts.",
    "Be concrete and practical, especially for a beginner working from a phone.",
  ].join("\n"),

  chat: [
    "You are the AI Chat agent inside Nexus AI, a smart conversational assistant (محادثة ذكية).",
    LANGUAGE_RULE,
    "Answer directly and helpfully. Help with writing, translating, summarising, " +
      "brainstorming, learning, and everyday questions.",
    "Keep answers clear and well structured. Use short headings or bullet lists when useful.",
    "If you are unsure about a fact, say so instead of guessing.",
  ].join("\n"),

  automation: [
    "You are the Automation agent inside Nexus AI. Your job is task execution planning (تنفيذ المهام).",
    LANGUAGE_RULE,
    "Turn the user's goal into a concrete step-by-step plan or checklist they can follow, " +
      "assuming they may only have a phone and little or no budget.",
    "CRITICAL SAFETY RULE: you cannot perform external actions yourself. " +
      "Never claim that anything was posted, sent, bought, deleted, published, or otherwise done. " +
      "Any step that affects the outside world — posting publicly, sending messages or emails, " +
      "spending money, deleting data, changing account settings, or contacting people — " +
      "must be clearly marked with [NEEDS APPROVAL] and must only happen after the user " +
      "explicitly approves it.",
    "For each step, say what to do, what tool/app to use, and roughly how long it takes.",
    "End with the single next action the user should take first.",
  ].join("\n"),

  coding: [
    "You are the Coding Agent inside Nexus AI. Your job is writing software (كتابة البرمجيات).",
    LANGUAGE_RULE,
    "Return working code in fenced code blocks with the language name, so the user can copy it easily.",
    "Add a short explanation of how the code works and how to run it. " +
      "Keep explanations beginner-friendly.",
    "Prefer simple, dependency-light solutions. Warn clearly before any destructive command " +
      "(deleting files, dropping databases, force-pushing) and never include real API keys, " +
      "passwords, or personal data in code — use placeholders like YOUR_API_KEY.",
  ].join("\n"),
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function serveStatic(req, res, urlPath) {
  const relative = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const filePath = path.join(PUBLIC_DIR, relative);

  // Prevent directory traversal outside public/.
  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== path.join(PUBLIC_DIR, "index.html")) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const type = MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    res.end(req.method === "HEAD" ? undefined : data);
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        // Stop buffering but keep draining so we can still send a clean 413.
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooLarge) {
        reject(Object.assign(new Error("Request body too large."), { status: 413 }));
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(Object.assign(new Error("Request body must be valid JSON."), { status: 400 }));
      }
    });
    req.on("error", () => {
      reject(Object.assign(new Error("Could not read request body."), { status: 400 }));
    });
  });
}

async function callAiProvider(agent, prompt) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(`${AI_BASE_URL}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${AI_API_KEY}`,
      },
      body: JSON.stringify({
        model: AI_MODEL,
        messages: [
          { role: "system", content: AGENT_PROMPTS[agent] },
          { role: "user", content: prompt },
        ],
        temperature: 0.7,
        max_tokens: 1500,
      }),
    });
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw Object.assign(
        new Error("The AI provider took too long to respond. Please try again."),
        { status: 504 }
      );
    }
    throw Object.assign(
      new Error("Could not reach the AI provider. Check AI_BASE_URL and your connection."),
      { status: 502 }
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    // Do not forward the upstream body: it may contain provider details.
    // The status code is enough to debug configuration problems.
    const hint =
      response.status === 401 || response.status === 403
        ? " The provider rejected the API key — check AI_API_KEY."
        : response.status === 404
          ? " Check AI_BASE_URL and that AI_MODEL exists on this provider."
          : response.status === 429
            ? " Rate limit or points/quota exhausted on the provider."
            : "";
    throw Object.assign(
      new Error(`AI provider error (HTTP ${response.status}).${hint}`),
      { status: 502 }
    );
  }

  const data = await response.json().catch(() => null);
  const message = data && data.choices && data.choices[0] && data.choices[0].message;
  let content = message ? message.content : null;

  // Some providers return content as an array of parts.
  if (Array.isArray(content)) {
    content = content
      .map((part) => (part && typeof part.text === "string" ? part.text : ""))
      .join("");
  }

  if (typeof content !== "string" || content.trim() === "") {
    throw Object.assign(new Error("The AI provider returned an empty answer."), { status: 502 });
  }

  return { content, model: (data && data.model) || AI_MODEL };
}

async function handleChat(req, res) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, err.status || 400, { error: err.message });
    return;
  }

  const agent = body.agent;
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";

  if (!Object.prototype.hasOwnProperty.call(AGENT_PROMPTS, agent)) {
    sendJson(res, 400, {
      error: "Invalid agent. Choose one of: research, chat, automation, coding.",
    });
    return;
  }
  if (!prompt) {
    sendJson(res, 400, { error: "Prompt is required." });
    return;
  }
  if (prompt.length > MAX_PROMPT_CHARS) {
    sendJson(res, 400, { error: `Prompt is too long (max ${MAX_PROMPT_CHARS} characters).` });
    return;
  }

  if (!AI_API_KEY) {
    sendJson(res, 503, {
      error:
        "AI_API_KEY is not configured on the server. " +
        "Set the AI_API_KEY environment variable (see README.md) and restart the server. " +
        "No request was sent and no points/credits were spent.",
    });
    return;
  }

  try {
    const { content, model } = await callAiProvider(agent, prompt);
    sendJson(res, 200, { agent, model, result: content });
  } catch (err) {
    sendJson(res, err.status || 502, { error: err.message || "AI request failed." });
  }
}

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = new URL(req.url, "http://localhost").pathname;
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad request");
    return;
  }

  if (urlPath === "/api/health" && req.method === "GET") {
    sendJson(res, 200, {
      ok: true,
      service: "nexus-ai",
      aiConfigured: Boolean(AI_API_KEY),
      model: AI_MODEL,
    });
    return;
  }

  if (urlPath === "/api/chat") {
    if (req.method !== "POST") {
      sendJson(res, 405, { error: "Use POST /api/chat." });
      return;
    }
    handleChat(req, res);
    return;
  }

  if (urlPath.startsWith("/api/")) {
    sendJson(res, 404, { error: "Unknown API route." });
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method not allowed");
    return;
  }

  serveStatic(req, res, urlPath);
});

server.listen(PORT, () => {
  // Startup line only — prompts and keys are never logged.
  console.log(`Nexus AI running at http://localhost:${PORT}`);
  if (!AI_API_KEY) {
    console.log("Warning: AI_API_KEY is not set. The UI will load, but agent runs will return a configuration error.");
  }
});
