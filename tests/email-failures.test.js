"use strict";
// Email silent-failure hardening: Resend failures are logged and
// surfaced in /api/health (no recipient/token), partial config is
// reported as misconfigured, and registration never locks a user out
// when verification mail cannot be sent. Generic responses unchanged.
const http = require("node:http"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn } = require("node:child_process");
const { emailConfigStatus } = require("../lib/email");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
const envOf = (obj) => (name) => obj[name] || "";
ok(emailConfigStatus(envOf({})).misconfigured === false, "unit: neither set = disabled, not misconfigured");
ok(emailConfigStatus(envOf({ RESEND_API_KEY: "k" })).misconfigured === true, "unit: key only = misconfigured");
ok(emailConfigStatus(envOf({ EMAIL_FROM: "a@b.c" })).missing[0] === "RESEND_API_KEY", "unit: from only = misconfigured, names missing");
ok(emailConfigStatus(envOf({ RESEND_API_KEY: "k", EMAIL_FROM: "a@b.c" })).configured === true, "unit: both set = configured");

class Client {
  constructor(port) { this.base = `http://127.0.0.1:${port}`; this.cookies = {}; this.csrf = ""; }
  async req(p, body) {
    const h = { "Content-Type": "application/json" };
    if (Object.keys(this.cookies).length) h.Cookie = Object.entries(this.cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; ");
    if (this.csrf) h["X-CSRF-Token"] = this.csrf;
    const res = await fetch(this.base + p, { method: body === undefined ? "GET" : "POST", headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const line of (res.headers.getSetCookie ? res.headers.getSetCookie() : [])) {
      const [pair] = line.split(";"); const i = pair.indexOf("=");
      const k = pair.slice(0, i), v = decodeURIComponent(pair.slice(i + 1));
      if (v) this.cookies[k] = v; else delete this.cookies[k];
    }
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
    if (json && json.csrfToken) this.csrf = json.csrfToken;
    return { status: res.status, json, text };
  }
}
async function scenario(port, extraEnv) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-email-fail-"));
  const child = spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: path.join(tmp, "data.json"),
      SESSION_SECRET: "test-session-secret-that-is-at-least-32-chars", ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = ""; child.stdout.on("data", d => (log += d)); child.stderr.on("data", d => (log += d));
  const client = new Client(port);
  for (let i = 0; i < 60; i++) { try { const r = await client.req("/api/health"); if (r.status === 200) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  return { child, client, getLog: () => log, tmp };
}
async function main() {
  // Mock Resend that always fails.
  const mock = http.createServer((req, res) => { let b = ""; req.on("data", c => (b += c)); req.on("end", () => { res.writeHead(500, { "Content-Type": "application/json" }); res.end('{"error":"mock failure"}'); }); });
  await new Promise(r => mock.listen(0, "127.0.0.1", r));
  const mockBase = `http://127.0.0.1:${mock.address().port}`;
  try {
    // 1) Provider configured but failing.
    let s = await scenario(3521, { RESEND_API_KEY: "test-key", EMAIL_FROM: "Nexus <noreply@example.test>", RESEND_BASE_URL: mockBase, PUBLIC_BASE_URL: "https://nexus.example.test" });
    try {
      let r = await s.client.req("/api/health");
      ok(r.json.emailConfigured === true && r.json.email.misconfigured === false && r.json.email.lastFailure === null, "health: configured, no failure yet");
      await s.client.req("/api/me");
      r = await s.client.req("/api/auth/register", { email: "fail@example.com", password: "correct-horse-99" });
      ok(r.status === 201 && r.json.emailVerification === "unavailable", "register succeeds, verification unavailable surfaced to owner");
      r = await s.client.req("/api/me");
      ok(r.json.authenticated === true, "register did not lock user out (signed in)");
      r = await s.client.req("/api/health");
      ok(r.json.email.lastFailure && r.json.email.lastFailure.kind === "verify" && r.json.email.lastFailure.reason === "provider_http_500", "health surfaces last failure kind+reason");
      ok(!JSON.stringify(r.json.email).includes("fail@example.com"), "health failure has no recipient");
      ok(s.getLog().includes("Account email (verify) failed to send: provider_http_500"), "send failure logged");
      ok(!s.getLog().includes("fail@example.com"), "log has no recipient");
      // Login still works (not stuck unverified).
      await s.client.req("/api/auth/logout", {});
      r = await s.client.req("/api/auth/login", { email: "fail@example.com", password: "correct-horse-99" });
      ok(r.status === 200, "login works after failed verification mail");
      // Reset request stays generic, failure recorded.
      r = await s.client.req("/api/auth/password-reset-request", { email: "fail@example.com" });
      ok(r.status === 200 && /If that email has an account/.test(r.json.message), "reset response generic despite provider failure");
      r = await s.client.req("/api/auth/password-reset-request", { email: "nobody@example.com" });
      ok(r.status === 200 && /If that email has an account/.test(r.json.message), "reset response generic for unknown email (no enumeration)");
      r = await s.client.req("/api/health");
      ok(r.json.email.lastFailure.kind === "reset", "health last failure updated to reset");
    } finally { s.child.kill(); fs.rmSync(s.tmp, { recursive: true, force: true }); }

    // 2) Partial config: only RESEND_API_KEY.
    s = await scenario(3522, { RESEND_API_KEY: "test-key" });
    try {
      let r = await s.client.req("/api/health");
      ok(r.json.emailConfigured === false && r.json.email.misconfigured === true && r.json.email.missing.includes("EMAIL_FROM"), "health: partial config misconfigured, names EMAIL_FROM");
      ok(s.getLog().includes("partially configured") && s.getLog().includes("EMAIL_FROM"), "boot log reports partial config");
      await s.client.req("/api/me");
      r = await s.client.req("/api/auth/register", { email: "partial@example.com", password: "correct-horse-99" });
      ok(r.status === 201 && r.json.emailVerification === "not-required", "register works under partial config");
      r = await s.client.req("/api/me");
      ok(r.json.authenticated === true, "partial config does not lock user out");
    } finally { s.child.kill(); fs.rmSync(s.tmp, { recursive: true, force: true }); }

    // 3) Partial config: only EMAIL_FROM.
    s = await scenario(3523, { EMAIL_FROM: "Nexus <noreply@example.test>" });
    try {
      const r = await s.client.req("/api/health");
      ok(r.json.email.misconfigured === true && r.json.email.missing.includes("RESEND_API_KEY"), "health: from-only misconfigured, names RESEND_API_KEY");
    } finally { s.child.kill(); fs.rmSync(s.tmp, { recursive: true, force: true }); }
  } finally { mock.close(); }
  console.log(`\n${passed} assertions passed`);
}
main().catch((err) => { console.error(err); process.exit(1); });
