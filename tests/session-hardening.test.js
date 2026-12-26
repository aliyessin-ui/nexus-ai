"use strict";
// Session hardening: 7d idle timeout (hourly-throttled lastSeenAt), 30d
// absolute cap preserved across rotation, session-id rotation + other-
// session revocation on MFA enable/regenerate/disable + password change,
// SameSite=Strict + Secure (production) session cookie, and cross-site
// top-level returns (Polar checkout / email links / Google OAuth state)
// still working under Strict.
const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { totpCode } = require("../lib/mfa");
const { makeStoreKeyring, decryptStorePayload, encryptStorePayload } = require("../lib/store-crypto");
const HOSTED = false;
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
const SECRET = "test-session-secret-at-least-32-chars-long";
const DAY = 24 * 60 * 60 * 1000;
class Client {
  constructor(port) { this.base = `http://127.0.0.1:${port}`; this.cookies = {}; this.csrf = ""; this.lastSetCookie = []; }
  async req(p, body, opts = {}) {
    const h = { ...(opts.headers || {}) };
    const cookies = opts.cookies !== undefined ? opts.cookies : this.cookies;
    if (Object.keys(cookies).length) h.Cookie = Object.entries(cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; ");
    if (body !== undefined) { h["Content-Type"] = "application/json"; if (this.csrf) h["X-CSRF-Token"] = this.csrf; }
    const res = await fetch(this.base + p, { method: body === undefined ? "GET" : "POST", headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    this.lastSetCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (opts.cookies === undefined) for (const line of this.lastSetCookie) {
      const [pair] = line.split(";"); const i = pair.indexOf("=");
      const v = decodeURIComponent(pair.slice(i + 1));
      if (v) this.cookies[pair.slice(0, i)] = v; else delete this.cookies[pair.slice(0, i)];
    }
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
    if (json && json.csrfToken && opts.cookies === undefined) this.csrf = json.csrfToken;
    return { status: res.status, json, text, headers: res.headers };
  }
}
async function boot(port, dataFile) {
  const env = { PATH: process.env.PATH || "", NODE_ENV: "production", PORT: String(port), DATA_FILE: dataFile, SESSION_SECRET: SECRET, PUBLIC_BASE_URL: `http://127.0.0.1:${port}` };
  if (HOSTED) env.POLAR_CHECKOUT_URL_PRO = "https://buy.polar.sh/test-pro-link";
  else Object.assign(env, { GOOGLE_CLIENT_ID: "test-client-id", GOOGLE_CLIENT_SECRET: "test-client-secret", GOOGLE_TOKEN_BASE_URL: "http://127.0.0.1:9" });
  const child = spawn(process.execPath, ["server.js"], { cwd: path.join(__dirname, ".."), env, stdio: ["ignore", "pipe", "pipe"] });
  for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) return child; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  throw new Error("server did not start");
}
function editStore(dataFile, fn) {
  const keyring = makeStoreKeyring(SECRET, null);
  const store = JSON.parse(decryptStorePayload(keyring, fs.readFileSync(dataFile, "utf8")).plaintext);
  fn(store);
  fs.writeFileSync(dataFile, encryptStorePayload(keyring, JSON.stringify(store)));
  return store;
}
async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-session-"));
  const dataFile = path.join(tmp, "data.json");
  const port = HOSTED ? 3522 : 3521;
  let child = await boot(port, dataFile);
  const pw = "correct-horse-999", pw2 = "correct-horse-1000";
  try {
    const c = new Client(port);
    await c.req("/api/me");
    let r = await c.req("/api/auth/register", { email: "sess@example.com", password: pw });
    ok(r.status === 201, "register ok");
    const cookieLine = c.lastSetCookie.find((x) => x.startsWith("sahbi_session=")) || "";
    ok(cookieLine.includes("HttpOnly") && cookieLine.includes("SameSite=Strict") && cookieLine.includes("Secure") && cookieLine.includes("Path=/") && cookieLine.includes(`Max-Age=${30 * 24 * 3600}`), "session cookie HttpOnly+SameSite=Strict+Secure in production, 30d Max-Age");
    ok(!c.lastSetCookie.some((x) => x.includes("SameSite=Lax") && x.startsWith("sahbi_session=")), "session cookie is not Lax");

    // Second session (other device), then password change rotates c + revokes other.
    const other = new Client(port); await other.req("/api/me");
    r = await other.req("/api/auth/login", { email: "sess@example.com", password: pw });
    ok(r.status === 200 && other.cookies.sahbi_session && other.cookies.sahbi_session !== c.cookies.sahbi_session, "second session distinct");
    const beforePw = c.cookies.sahbi_session;
    r = await c.req("/api/account", { action: "change-password", password: pw, newPassword: pw2 });
    ok(r.status === 200, "change-password ok");
    ok(c.cookies.sahbi_session && c.cookies.sahbi_session !== beforePw, "password change rotates current session id");
    ok(c.lastSetCookie.some((x) => x.startsWith("sahbi_session=") && x.includes("SameSite=Strict") && x.includes("Secure")), "rotated cookie keeps Strict+Secure");
    r = await c.req("/api/me", undefined, { cookies: { sahbi_session: beforePw } });
    ok(r.json && r.json.authenticated === false, "old session id invalid after password change");
    r = await other.req("/api/me");
    ok(r.json && r.json.authenticated === false, "other session revoked on password change");
    r = await c.req("/api/me");
    ok(r.json && r.json.authenticated === true, "rotated session works");

    // MFA enable / regenerate / disable each rotate.
    r = await c.req("/api/account", { action: "mfa-setup", password: pw2 });
    ok(r.status === 200 && r.json.secret, "mfa-setup ok");
    const secret = r.json.secret;
    const beforeEnable = c.cookies.sahbi_session;
    r = await c.req("/api/account", { action: "mfa-enable", password: pw2, code: totpCode(secret) });
    ok(r.status === 200 && Array.isArray(r.json.recoveryCodes), "mfa-enable ok");
    const recovery = r.json.recoveryCodes;
    ok(c.cookies.sahbi_session !== beforeEnable, "MFA enable rotates session id");
    r = await c.req("/api/me", undefined, { cookies: { sahbi_session: beforeEnable } });
    ok(r.json.authenticated === false, "pre-MFA session id invalid");
    const beforeRegen = c.cookies.sahbi_session;
    r = await c.req("/api/account", { action: "mfa-regenerate-recovery-codes", password: pw2, code: recovery[0] });
    ok(r.status === 200 && Array.isArray(r.json.recoveryCodes), "mfa-regenerate ok");
    ok(c.cookies.sahbi_session !== beforeRegen, "MFA regenerate rotates session id");
    const newRecovery = r.json.recoveryCodes;
    const beforeDisable = c.cookies.sahbi_session;
    r = await c.req("/api/account", { action: "mfa-disable", password: pw2, code: newRecovery[0] });
    ok(r.status === 200, "mfa-disable ok");
    ok(c.cookies.sahbi_session !== beforeDisable, "MFA disable rotates session id");
    r = await c.req("/api/me", undefined, { cookies: { sahbi_session: beforeDisable } });
    ok(r.json.authenticated === false, "pre-disable session id invalid");

    // Cross-site top-level return under Strict: browser withholds the
    // session cookie on the cross-site navigation (shell still loads),
    // then same-origin API calls carry it and the user is signed in.
    r = await c.req("/?verify=deadbeef", undefined, { cookies: {}, headers: { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate" } });
    ok(r.status === 200, "email verify/reset top-level return loads shell without session cookie");
    if (HOSTED) {
      r = await c.req("/api/billing/checkout", { plan: "pro" });
      ok(r.status === 200 && String(r.json.checkoutUrl).startsWith("https://buy.polar.sh/"), "Polar checkout URL issued (mock template)");
      r = await c.req("/?checkout=success", undefined, { cookies: {}, headers: { "Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate" } });
      ok(r.status === 200, "Polar return top-level navigation loads shell");
    } else {
      r = await c.req("/api/google/connect");
      const stateLine = c.lastSetCookie.find((x) => x.startsWith("sahbi_google_state=")) || "";
      ok(r.status === 302 && stateLine.includes("SameSite=Lax") && stateLine.includes("HttpOnly"), "Google state cookie is the targeted Lax exception");
      const state = new URL(r.headers.get("location")).searchParams.get("state");
      // Callback as Google sends it: cross-site top-level GET, state
      // cookie present (Lax), session cookie withheld (Strict).
      r = await c.req(`/api/google/callback?code=abc&state=${encodeURIComponent(state)}`, undefined,
        { cookies: { sahbi_google_state: c.cookies.sahbi_google_state }, headers: { "Sec-Fetch-Site": "cross-site" } });
      ok(r.status === 302 && !(r.headers.get("location") || "").includes("state-mismatch"), "OAuth callback state validates without session cookie (token exchange to dead mock fails after)");
    }
    r = await c.req("/api/me");
    ok(r.json.authenticated === true, "same-origin API after cross-site return is authenticated");

    // Idle + absolute expiry via store edits + restart.
    const liveToken = c.cookies.sahbi_session;
    child.kill(); await new Promise((r2) => child.once("exit", r2));
    // lastSeen 6d ago: alive, and touch updates it (throttle window passed).
    editStore(dataFile, (s) => { s.sessions.forEach((x) => { x.lastSeenAt = Date.now() - 6 * DAY; }); });
    child = await boot(port, dataFile);
    const c2 = new Client(port); c2.cookies = { sahbi_session: liveToken };
    r = await c2.req("/api/me");
    ok(r.json.authenticated === true, "session idle 6d still alive");
    child.kill(); await new Promise((r2) => child.once("exit", r2));
    let touched = null;
    editStore(dataFile, (s) => { touched = s.sessions[0] && s.sessions[0].lastSeenAt; });
    ok(touched && Date.now() - touched < 60 * 1000, "lastSeenAt touched on use");
    // Idle 8d: expired even though absolute expiry is in the future.
    editStore(dataFile, (s) => { s.sessions.forEach((x) => { x.lastSeenAt = Date.now() - 8 * DAY; x.expiresAt = Date.now() + 10 * DAY; }); });
    child = await boot(port, dataFile);
    r = await c2.req("/api/me");
    ok(r.json.authenticated === false, "session idle 8d expired (7d idle timeout)");
    child.kill(); await new Promise((r2) => child.once("exit", r2));
    let remaining = -1;
    editStore(dataFile, (s) => { remaining = s.sessions.length; });
    ok(remaining === 0, "idle-expired session pruned from store");
    // Absolute: fresh lastSeen but expiresAt passed -> expired.
    const absToken = crypto.randomBytes(32).toString("base64url");
    editStore(dataFile, (s) => {
      s.sessions.push({ tokenHash: crypto.createHash("sha256").update(absToken).digest("hex"), userId: s.users[0].id, createdAt: new Date(Date.now() - 31 * DAY).toISOString(), lastSeenAt: Date.now(), expiresAt: Date.now() - 1000 });
    });
    child = await boot(port, dataFile);
    const c3 = new Client(port); c3.cookies = { sahbi_session: absToken };
    r = await c3.req("/api/me");
    ok(r.json.authenticated === false, "absolute 30d expiry enforced despite fresh lastSeen");
    // Legacy session without lastSeenAt: grandfathered once, then stamped.
    const legacyToken = crypto.randomBytes(32).toString("base64url");
    child.kill(); await new Promise((r2) => child.once("exit", r2));
    editStore(dataFile, (s) => {
      s.sessions.push({ tokenHash: crypto.createHash("sha256").update(legacyToken).digest("hex"), userId: s.users[0].id, createdAt: new Date(Date.now() - 20 * DAY).toISOString(), expiresAt: Date.now() + 10 * DAY });
    });
    child = await boot(port, dataFile);
    const c4 = new Client(port); c4.cookies = { sahbi_session: legacyToken };
    r = await c4.req("/api/me");
    ok(r.json.authenticated === true, "legacy session without lastSeenAt grandfathered on upgrade");
  } finally { try { child.kill(); } catch {} }
  console.log(`session-hardening: ${passed} assertions passed (${HOSTED ? "hosted" : "open-source"})`);
}
main().catch((e) => { console.error(e); process.exit(1); });
