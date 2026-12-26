"use strict";
/* Gmail + Google Calendar OAuth: pure helpers + full flow against a local
   mock Google (auth redirect, PKCE callback, encrypted refresh token,
   401-refresh retry, confirmed writes, disconnect/revoke, disabled mode).
   No real Google account, no live calls. */
const assert = require("node:assert");
const http = require("node:http"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn } = require("node:child_process");
const G = require("../lib/google");
let passed = 0;
function ok(name, cond) { assert.ok(cond, name); passed++; console.log(`ok ${passed} - ${name}`); }
function listen(s) { return new Promise((r) => s.listen(0, "127.0.0.1", () => r(s.address().port))); }
const b64url = (s) => Buffer.from(s, "utf8").toString("base64url");

(async () => {
  // Pure helpers
  ok("scopes minimal set", G.GOOGLE_SCOPES.length === 4 && G.GOOGLE_SCOPES.some((s) => s.endsWith("gmail.readonly")) && G.GOOGLE_SCOPES.some((s) => s.endsWith("calendar.events")));
  ok("configured gate", !G.googleConfigured(() => "") && G.googleConfigured((n) => (n === "GOOGLE_CLIENT_ID" || n === "GOOGLE_CLIENT_SECRET" ? "x" : "")));
  const pkce = G.createPkcePair();
  ok("pkce S256", pkce.challenge === require("node:crypto").createHash("sha256").update(pkce.verifier).digest("base64url"));
  const authUrl = G.buildAuthUrl((n) => (n === "GOOGLE_CLIENT_ID" ? "cid" : ""), { redirectUri: "https://x.example/api/google/callback", state: "st", codeChallenge: pkce.challenge, promptConsent: true });
  ok("auth url", authUrl.startsWith("https://accounts.google.com/o/oauth2/v2/auth?") && authUrl.includes("code_challenge_method=S256") && authUrl.includes("access_type=offline") && authUrl.includes("prompt=consent"));
  const summary = G.gmailMessageSummary({ id: "m1", snippet: "hi", labelIds: ["UNREAD"], payload: { headers: [{ name: "From", value: "a@b.c" }, { name: "Subject", value: "Hello" }] } });
  ok("gmail summary", summary.subject === "Hello" && summary.from === "a@b.c" && summary.unread === true);
  const text = G.extractGmailText({ snippet: "snip", payload: { mimeType: "multipart/alternative", parts: [
    { mimeType: "text/html", body: { data: b64url("<p>html</p>") } },
    { mimeType: "text/plain", body: { data: b64url("plain body") } },
  ] } });
  ok("gmail text prefers plain", text === "plain body");
  ok("gmail text html fallback", G.extractGmailText({ payload: { mimeType: "text/html", body: { data: b64url("<p>Hi<br>there</p>") } } }).includes("Hi"));
  const raw = Buffer.from(G.buildRawEmail({ to: "x@y.z", subject: "سلام", text: "body text" }), "base64url").toString("utf8");
  ok("raw email encoded subject", raw.includes("To: x@y.z") && raw.includes("=?UTF-8?B?") && Buffer.from(raw.split("\r\n\r\n")[1].replace(/\r\n/g, ""), "base64").toString() === "body text");
  ok("email validation", G.isValidEmail("a@b.co") && !G.isValidEmail("not-an-email") && !G.isValidEmail("a@b"));
  ok("calendar summary", G.calendarEventSummary({ id: "e1", summary: "Meet", start: { dateTime: "2026-12-26T10:00:00Z" }, end: { dateTime: "2026-12-26T11:00:00Z" } }).summary === "Meet");

  // Mock Google
  const seen = [];
  let gmail401Once = true;
  const mock = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c));
    req.on("end", () => {
      const send = (code, o) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
      seen.push({ url: req.url, method: req.method, auth: req.headers.authorization || "", body: b });
      if (req.url === "/token" && req.method === "POST") {
        const form = new URLSearchParams(b);
        if (form.get("grant_type") === "authorization_code") {
          if (!form.get("code_verifier")) return send(400, { error: "invalid_request" });
          return send(200, { access_token: "access-1", refresh_token: "refresh-secret-1", expires_in: 3600, scope: G.GOOGLE_SCOPES.join(" ") });
        }
        if (form.get("grant_type") === "refresh_token") {
          if (form.get("refresh_token") !== "refresh-secret-1") return send(400, { error: "invalid_grant" });
          return send(200, { access_token: "access-2", expires_in: 3600 });
        }
        return send(400, { error: "unsupported_grant_type" });
      }
      if (req.url === "/revoke" && req.method === "POST") return send(200, {});
      if (req.url.startsWith("/gmail/v1/users/me/profile")) return send(200, { emailAddress: "user@gmail.example" });
      if (req.url.startsWith("/gmail/v1/users/me/messages?")) {
        if (gmail401Once && req.headers.authorization === "Bearer access-1") { gmail401Once = false; return send(401, { error: {} }); }
        return send(200, { messages: [{ id: "m1" }] });
      }
      if (req.url.startsWith("/gmail/v1/users/me/messages/m1?format=metadata")) {
        return send(200, { id: "m1", snippet: "preview text", labelIds: ["INBOX", "UNREAD"], payload: { headers: [{ name: "From", value: "boss@example.com" }, { name: "Subject", value: "Report" }, { name: "Date", value: "Fri, 25 Dec 2026" }] } });
      }
      if (req.url.startsWith("/gmail/v1/users/me/messages/m1?format=full")) {
        return send(200, { id: "m1", snippet: "preview", payload: { mimeType: "text/plain", headers: [{ name: "Subject", value: "Report" }], body: { data: b64url("Full body here") } } });
      }
      if (req.url === "/gmail/v1/users/me/messages/send" && req.method === "POST") return send(200, { id: "sent1" });
      if (req.url.startsWith("/calendar/v3/calendars/primary/events?")) {
        return send(200, { items: [{ id: "e1", summary: "Dentist", start: { dateTime: "2026-12-27T09:00:00Z" }, end: { dateTime: "2026-12-27T10:00:00Z" } }] });
      }
      if (req.url === "/calendar/v3/calendars/primary/events" && req.method === "POST") {
        const payload = JSON.parse(b || "{}");
        return send(200, { id: "e2", summary: payload.summary, start: payload.start, end: payload.end, htmlLink: "https://calendar.example/e2" });
      }
      return send(404, { error: { message: "not found" } });
    });
  });
  const mockPort = await listen(mock);
  const mockBase = `http://127.0.0.1:${mockPort}`;

  async function boot(port, extraEnv) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-google-"));
    const child = spawn(process.execPath, ["server.js"], {
      cwd: path.join(__dirname, ".."),
      env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: path.join(tmp, "data.json"), SESSION_SECRET: "test-session-secret-0123456789abcdef", PUBLIC_BASE_URL: `http://127.0.0.1:${port}`, ...extraEnv },
      stdio: ["ignore", "pipe", "pipe"],
    });
    for (let i = 0; i < 50; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) break; } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    return { child, tmp };
  }
  function client(port) {
    const cookies = {}; let csrf = "";
    async function req(p, body, opts = {}) {
      const h = { ...(opts.headers || {}) };
      if (body !== undefined) h["Content-Type"] = "application/json";
      if (Object.keys(cookies).length) h.Cookie = Object.entries(cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; ");
      if (csrf && body !== undefined) h["X-CSRF-Token"] = csrf;
      const res = await fetch(`http://127.0.0.1:${port}${p}`, {
        method: body === undefined ? "GET" : "POST", headers: h,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "manual",
      });
      for (const line of (res.headers.getSetCookie ? res.headers.getSetCookie() : [])) {
        const [pair] = line.split(";"); const i = pair.indexOf("=");
        const val = decodeURIComponent(pair.slice(i + 1));
        if (val) cookies[pair.slice(0, i)] = val; else delete cookies[pair.slice(0, i)];
      }
      const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
      if (json && json.csrfToken) csrf = json.csrfToken;
      return { status: res.status, json, text, headers: res.headers };
    }
    return { req, cookies };
  }

  const port = 3479;
  const { child, tmp } = await boot(port, {
    GOOGLE_CLIENT_ID: "test-client-id", GOOGLE_CLIENT_SECRET: "test-client-secret",
    GOOGLE_AUTH_BASE_URL: mockBase, GOOGLE_TOKEN_BASE_URL: mockBase, GOOGLE_API_BASE_URL: mockBase,
  });
  try {
    const c = client(port);
    let r = await c.req("/api/google/status");
    ok("status configured, not connected", r.status === 200 && r.json.configured === true && r.json.connected === false && r.json.authenticated === false);
    r = await c.req("/api/google/connect");
    ok("connect requires login", r.status === 401);
    await c.req("/api/me");
    r = await c.req("/api/auth/register", { email: "guser@example.com", password: "correct-horse-123" });
    ok("register", r.status === 201 || r.status === 200);
    r = await c.req("/api/google/connect");
    const loc = r.headers.get("location") || "";
    const authParams = new URL(loc).searchParams;
    ok("connect redirects to Google with PKCE+state", r.status === 302 && loc.startsWith(`${mockBase}/o/oauth2/v2/auth?`) && authParams.get("code_challenge_method") === "S256" && Boolean(authParams.get("state")) && authParams.get("redirect_uri") === `http://127.0.0.1:${port}/api/google/callback`);
    const state = authParams.get("state");
    // Wrong state rejected
    r = await c.req(`/api/google/callback?code=abc&state=wrong-state`);
    ok("state mismatch rejected", r.status === 302 && (r.headers.get("location") || "").includes("google=state-mismatch"));
    // The failed attempt cleared the state cookie; reconnect for a fresh state
    r = await c.req("/api/google/connect");
    const state2 = new URL(r.headers.get("location")).searchParams.get("state");
    r = await c.req(`/api/google/callback?code=auth-code-1&state=${encodeURIComponent(state2)}`);
    ok("callback connects", r.status === 302 && (r.headers.get("location") || "").includes("google=connected"));
    const tokenCall = seen.find((x) => x.url === "/token");
    ok("code exchanged with verifier", tokenCall && new URLSearchParams(tokenCall.body).get("grant_type") === "authorization_code" && Boolean(new URLSearchParams(tokenCall.body).get("code_verifier")));
    r = await c.req("/api/google/status");
    ok("status connected with email, no tokens", r.json.connected === true && r.json.email === "user@gmail.example" && !JSON.stringify(r.json).includes("refresh-secret") && !JSON.stringify(r.json).includes("access-"));
    const stored = fs.readFileSync(path.join(tmp, "data.json"), "utf8");
    const { makeStoreKeyring, decryptStorePayload } = require("../lib/store-crypto");
    const decrypted = decryptStorePayload(makeStoreKeyring("test-session-secret-0123456789abcdef", null), stored).plaintext;
    ok("refresh token encrypted at rest", stored.startsWith("sahbi-store:v1:") && !stored.includes("refresh-secret-1") && !decrypted.includes("refresh-secret-1") && decrypted.includes("refreshTokenEnc"));
    r = await c.req("/api/connectors");
    const gmail = r.json.connectors.find((x) => x.id === "gmail");
    const cal = r.json.connectors.find((x) => x.id === "google-calendar");
    ok("connectors listed configured", gmail && gmail.configured === true && cal && cal.configured === true && r.json.costPolicy.gmail === "oauth-rate-limited");
    // Gmail list triggers 401 -> refresh -> retry
    r = await c.req("/api/google/action", { action: "gmail-list", maxResults: 5 });
    ok("gmail list after refresh retry", r.status === 200 && r.json.messages.length === 1 && r.json.messages[0].subject === "Report" && r.json.messages[0].unread === true);
    ok("refresh grant used", seen.some((x) => x.url === "/token" && new URLSearchParams(x.body).get("grant_type") === "refresh_token"));
    r = await c.req("/api/google/action", { action: "gmail-read", id: "m1" });
    ok("gmail read text", r.status === 200 && r.json.message.text === "Full body here");
    r = await c.req("/api/google/action", { action: "gmail-send", to: "a@b.co", subject: "Hi", text: "Body" });
    ok("send requires confirmation", r.status === 400 && /Confirmation/.test(r.json.error));
    r = await c.req("/api/google/action", { action: "gmail-send", confirmed: true, to: "bad", subject: "Hi", text: "Body" });
    ok("send validates recipient", r.status === 400);
    r = await c.req("/api/google/action", { action: "gmail-send", confirmed: true, to: "a@b.co", subject: "Hi", text: "Body" });
    ok("send ok", r.status === 200 && r.json.id === "sent1");
    r = await c.req("/api/google/action", { action: "calendar-list" });
    ok("calendar list", r.status === 200 && r.json.events[0].summary === "Dentist");
    r = await c.req("/api/google/action", { action: "calendar-create", summary: "Meet", start: "2026-12-28T10:00:00Z", end: "2026-12-28T11:00:00Z" });
    ok("event create requires confirmation", r.status === 400 && /Confirmation/.test(r.json.error));
    r = await c.req("/api/google/action", { action: "calendar-create", confirmed: true, summary: "Meet", start: "2026-12-28T11:00:00Z", end: "2026-12-28T10:00:00Z" });
    ok("event validates times", r.status === 400);
    r = await c.req("/api/google/action", { action: "calendar-create", confirmed: true, summary: "Meet", start: "2026-12-28T10:00:00Z", end: "2026-12-28T11:00:00Z", timeZone: "Africa/Algiers" });
    ok("event create ok", r.status === 200 && r.json.event.summary === "Meet");
    r = await c.req("/api/account", { action: "export" });
    ok("export strips google tokens", r.status === 200 && !JSON.stringify(r.json).includes("refreshTokenEnc") && !JSON.stringify(r.json).includes("googleAuth"));
    const home = await c.req("/");
    ok("homepage google panel", home.text.includes('id="google-tool"') && home.text.includes("google.js") && home.text.includes('id="google-connect"'));
    r = await c.req("/api/google/disconnect", {});
    ok("disconnect revokes", r.status === 200 && r.json.connected === false && r.json.revoked === true && seen.some((x) => x.url === "/revoke"));
    r = await c.req("/api/google/action", { action: "gmail-list" });
    ok("action after disconnect rejected", r.status === 401);
  } finally { child.kill(); }

  // Disabled mode: no Google env
  const port2 = 3480;
  const second = await boot(port2, {});
  try {
    const c = client(port2);
    let r = await c.req("/api/google/status");
    ok("disabled status honest", r.status === 200 && r.json.configured === false && /GOOGLE_CLIENT_ID/.test(r.json.hint));
    r = await c.req("/api/google/connect");
    ok("disabled connect 503", r.status === 503 && r.json.code === "google_not_configured");
    r = await c.req("/api/connectors");
    const gmail = r.json.connectors.find((x) => x.id === "gmail");
    ok("disabled connector configured:false", gmail && gmail.configured === false);
    await c.req("/api/me");
    await c.req("/api/auth/register", { email: "duser@example.com", password: "correct-horse-123" });
    r = await c.req("/api/google/action", { action: "gmail-list" });
    ok("disabled action 503", r.status === 503 && r.json.code === "google_not_configured");
  } finally { second.child.kill(); mock.close(); }

  console.log(`\n${passed} assertions passed`);
})().catch((e) => { console.error(e); process.exit(1); });
