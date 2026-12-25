"use strict";
// Gmail + Google Calendar OAuth connectors — zero-dependency.
// Env-gated: honestly disabled until GOOGLE_CLIENT_ID and
// GOOGLE_CLIENT_SECRET are set by the operator (same pattern as Resend
// email). Each user connects their OWN Google account; the refresh token
// is stored AES-256-GCM encrypted per user (server.js) and never returned
// to the browser. Writes (send email, create event) always require an
// explicit confirmed:true from the UI — agents never write autonomously.
const crypto = require("node:crypto");

// Minimal scopes for what Nexus actually does:
// - gmail.readonly: list/search/read messages (cannot modify or delete)
// - gmail.send: send only (cannot read drafts or modify mailbox)
// - calendar.readonly: list upcoming events
// - calendar.events: create events (also technically allows edit/delete of
//   events; Nexus only creates, and only after user confirmation)
const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events",
];

function googleConfigured(env) {
  return Boolean(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET"));
}

// Endpoints come from the server environment only. Overrides exist for
// tests / Google Workspace proxies; server.js validates them and uses
// DNS-pinned fetch for the real Google hosts.
function googleEndpoints(env) {
  const clean = (v, d) => (v || d).replace(/\/+$/, "");
  return {
    authBase: clean(env("GOOGLE_AUTH_BASE_URL"), "https://accounts.google.com"),
    tokenBase: clean(env("GOOGLE_TOKEN_BASE_URL"), "https://oauth2.googleapis.com"),
    apiBase: clean(env("GOOGLE_API_BASE_URL"), "https://www.googleapis.com"),
    overridden: Boolean(env("GOOGLE_AUTH_BASE_URL") || env("GOOGLE_TOKEN_BASE_URL") || env("GOOGLE_API_BASE_URL")),
  };
}

function createPkcePair() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

function buildAuthUrl(env, { redirectUri, state, codeChallenge, promptConsent }) {
  const { authBase } = googleEndpoints(env);
  const params = new URLSearchParams({
    client_id: env("GOOGLE_CLIENT_ID"),
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    include_granted_scopes: "true",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  // Consent screen only when we need a (new) refresh token; Google only
  // issues one on first consent unless prompt=consent is sent.
  if (promptConsent) params.set("prompt", "consent");
  return `${authBase}/o/oauth2/v2/auth?${params.toString()}`;
}

function headerValue(headers, name) {
  const list = Array.isArray(headers) ? headers : [];
  const found = list.find((h) => h && String(h.name || "").toLowerCase() === name.toLowerCase());
  return found ? String(found.value || "") : "";
}

function gmailMessageSummary(msg) {
  const payload = (msg && msg.payload) || {};
  return {
    id: String((msg && msg.id) || ""),
    threadId: String((msg && msg.threadId) || ""),
    from: headerValue(payload.headers, "From").slice(0, 200),
    subject: headerValue(payload.headers, "Subject").slice(0, 300) || "(no subject)",
    date: headerValue(payload.headers, "Date").slice(0, 100),
    snippet: String((msg && msg.snippet) || "").slice(0, 300),
    unread: Array.isArray(msg && msg.labelIds) && msg.labelIds.includes("UNREAD"),
  };
}

function decodeBase64Url(data) {
  try { return Buffer.from(String(data || "").replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"); }
  catch { return ""; }
}

// Extract readable text from a Gmail message payload: prefer text/plain
// parts, fall back to stripped text/html, then the snippet.
function extractGmailText(msg, maxChars = 20000) {
  const plain = [];
  const html = [];
  const walk = (part) => {
    if (!part || typeof part !== "object") return;
    const mime = String(part.mimeType || "");
    const data = part.body && part.body.data;
    if (data && mime === "text/plain") plain.push(decodeBase64Url(data));
    else if (data && mime === "text/html") html.push(decodeBase64Url(data));
    if (Array.isArray(part.parts)) part.parts.forEach(walk);
  };
  walk(msg && msg.payload);
  let text = plain.join("\n").trim();
  if (!text && html.length) {
    text = html.join("\n")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
      .replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  }
  if (!text) text = String((msg && msg.snippet) || "");
  return text.slice(0, maxChars);
}

function calendarEventSummary(ev) {
  const start = (ev && ev.start) || {};
  const end = (ev && ev.end) || {};
  return {
    id: String((ev && ev.id) || ""),
    summary: String((ev && ev.summary) || "(no title)").slice(0, 300),
    start: start.dateTime || start.date || null,
    end: end.dateTime || end.date || null,
    location: String((ev && ev.location) || "").slice(0, 200),
    htmlLink: (ev && ev.htmlLink) || null,
  };
}

const EMAIL_PATTERN = /^[^\s@<>()[\]\\.,;:"']+@[^\s@<>()[\]\\.,;:"']+\.[^\s@<>()[\]\\.,;:"']+$/;
function isValidEmail(value) {
  return typeof value === "string" && value.length <= 254 && EMAIL_PATTERN.test(value.trim());
}

// RFC 822 message, base64url-encoded for gmail.users.messages.send.
// Header values are stripped of CR/LF to prevent header injection.
function buildRawEmail({ to, subject, text }) {
  const cleanHeader = (v) => String(v || "").replace(/[\r\n]+/g, " ").trim();
  const encodedSubject = /[^\x20-\x7e]/.test(subject || "")
    ? `=?UTF-8?B?${Buffer.from(cleanHeader(subject), "utf8").toString("base64")}?=`
    : cleanHeader(subject);
  const raw = [
    `To: ${cleanHeader(to)}`,
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(String(text || ""), "utf8").toString("base64").replace(/(.{76})/g, "$1\r\n"),
  ].join("\r\n");
  return Buffer.from(raw, "utf8").toString("base64url");
}

module.exports = {
  GOOGLE_SCOPES,
  googleConfigured,
  googleEndpoints,
  createPkcePair,
  buildAuthUrl,
  gmailMessageSummary,
  extractGmailText,
  calendarEventSummary,
  isValidEmail,
  buildRawEmail,
};
