"use strict";
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn } = require("node:child_process");
const { generateSecret, totpCode, verifyTotp, verifyTotpStep, otpauthUrl } = require("../lib/mfa");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
const secret = generateSecret();
ok(/^[A-Z2-7]{32}$/.test(secret), "secret is 32-char base32");
const now = Date.now();
const code = totpCode(secret, now);
ok(/^\d{6}$/.test(code), "code is 6 digits");
ok(verifyTotp(secret, code, now), "current code verifies");
ok(verifyTotp(secret, totpCode(secret, now - 30000), now), "previous step accepted (drift)");
ok(!verifyTotp(secret, "000000" === code ? "111111" : "000000", now), "wrong code rejected");
ok(!verifyTotp(secret, "12345", now), "short code rejected");
ok(otpauthUrl(secret, "a@example.com").startsWith("otpauth://totp/"), "otpauth url");
// RFC 4226 vector: secret "12345678901234567890" base32, counter 1 -> 287082
ok(totpCode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 30000) === "287082", "RFC test vector");
// Replay prevention primitives: matched step is reported exactly.
ok(verifyTotpStep(secret, code, now) === Math.floor(now / 30000), "verifyTotpStep returns current step");
ok(verifyTotpStep(secret, totpCode(secret, now - 30000), now) === Math.floor(now / 30000) - 1, "verifyTotpStep returns drift step");
ok(verifyTotpStep(secret, "000000" === code ? "111111" : "000000", now) === null, "verifyTotpStep null on wrong code");

// Integration: changing/disabling MFA needs password + current code, and
// a TOTP code cannot be replayed inside its validity window.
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
async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-mfa-"));
  const port = 3511;
  const child = spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: path.join(tmp, "data.json"), SESSION_SECRET: "test-session-secret-at-least-32-chars-long" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    const c = new Client(port);
    await c.req("/api/me");
    const pw = "correct-horse-99";
    let r = await c.req("/api/auth/register", { email: "mfa@example.com", password: pw });
    ok(r.status === 201, "register");
    r = await c.req("/api/account", { action: "mfa-setup", password: pw });
    ok(r.status === 200 && r.json.secret, "initial MFA setup with password only (not yet enabled)");
    const firstSecret = r.json.secret;
    const enableCode = totpCode(firstSecret);
    const wrongCode = ["000000","111111","222222","333333"].find(x => ![ -30000,0,30000].some(d => totpCode(firstSecret, Date.now()+d) === x));
    r = await c.req("/api/account", { action: "mfa-enable", password: pw, code: enableCode });
    ok(r.status === 200 && Array.isArray(r.json.recoveryCodes) && r.json.recoveryCodes.length === 8, "MFA enabled, recovery codes issued");
    const recovery = r.json.recoveryCodes.slice();

    // Replay: the code that enabled MFA must not work again for login.
    await c.req("/api/auth/logout", {});
    r = await c.req("/api/auth/login", { email: "mfa@example.com", password: pw, mfaCode: enableCode });
    ok(r.status === 401 && r.json.code === "mfa_required", "enabling TOTP code cannot be replayed at login");
    // Recovery code still works (and is consumed).
    r = await c.req("/api/auth/login", { email: "mfa@example.com", password: pw, mfaCode: recovery[0] });
    ok(r.status === 200, "login with recovery code");

    // Changing MFA: password alone must NOT replace an enabled MFA.
    r = await c.req("/api/account", { action: "mfa-setup", password: pw });
    ok(r.status === 401 && r.json.code === "mfa_required", "mfa-setup while enabled rejected without current code");
    r = await c.req("/api/me");
    ok(r.json.user && r.json.user.mfaEnabled === true, "MFA still enabled after rejected change");
    r = await c.req("/api/account", { action: "mfa-setup", password: pw, code: wrongCode });
    ok(r.status === 401, "mfa-setup while enabled rejected with wrong code");
    r = await c.req("/api/account", { action: "mfa-setup", password: pw, code: recovery[0] });
    ok(r.status === 401, "consumed recovery code cannot authorize MFA change");
    r = await c.req("/api/account", { action: "mfa-setup", password: pw, code: recovery[1] });
    ok(r.status === 200 && r.json.secret, "mfa-setup while enabled accepted with recovery code");
    const newSecret = r.json.secret;
    r = await c.req("/api/account", { action: "mfa-enable", password: pw, code: totpCode(newSecret) });
    ok(r.status === 200 && r.json.recoveryCodes.length === 8, "new MFA enabled after change");
    const recovery2 = r.json.recoveryCodes.slice();

    // Disabling: password alone is not enough.
    r = await c.req("/api/account", { action: "mfa-disable", password: pw });
    ok(r.status === 401, "mfa-disable rejected without code");
    r = await c.req("/api/account", { action: "mfa-disable", password: pw, code: recovery2[0] });
    ok(r.status === 200, "mfa-disable accepted with password + recovery code");
    r = await c.req("/api/me");
    ok(r.json.user && r.json.user.mfaEnabled === false, "MFA disabled");
    console.log(`\n${passed} assertions passed`);
  } finally { child.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
}
main().catch((err) => { console.error(err); process.exit(1); });
