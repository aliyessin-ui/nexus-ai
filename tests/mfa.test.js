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

// Recovery codes: 80-bit grouped base32, HMAC-peppered storage, legacy dual-verify.
const crypto = require("node:crypto");
const { RECOVERY_CODE_BYTES, generateRecoveryCode, normalizeRecoveryCode, hashRecoveryCode, isLegacyRecoveryHash, recoveryHashesOutdated, verifyRecoveryCodeHash } = require("../lib/mfa");
const CUR = "current-session-secret-at-least-32-chars", OLD = "old-session-secret-at-least-32-chars!!";
ok(RECOVERY_CODE_BYTES === 10, "recovery codes carry 80 bits (10 bytes)");
const rc = generateRecoveryCode();
ok(/^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/.test(rc), "recovery code is grouped base32 XXXX-XXXX-XXXX-XXXX");
ok(normalizeRecoveryCode(rc).length === 16, "normalized recovery code is 16 base32 chars (80 bits)");
ok(new Set(Array.from({ length: 50 }, generateRecoveryCode)).size === 50, "recovery codes are unique");
const stored = hashRecoveryCode(rc, CUR);
ok(/^hmac1:[A-Za-z0-9_-]{16}:[0-9a-f]{64}$/.test(stored), "stored recovery code is hmac1:<kid>:<hex>");
const plainSha = crypto.createHash("sha256").update(rc).digest("hex");
const plainShaNorm = crypto.createHash("sha256").update(normalizeRecoveryCode(rc)).digest("hex");
ok(!stored.includes(plainSha) && !stored.includes(plainShaNorm) && stored !== plainSha, "stored value is not a plain SHA-256 of the code");
ok(verifyRecoveryCodeHash(stored, rc, [CUR]), "new recovery code verifies");
ok(verifyRecoveryCodeHash(stored, rc.toLowerCase().replace(/-/g, ""), [CUR]), "recovery code verifies lowercase without hyphens");
ok(verifyRecoveryCodeHash(stored, rc.replace(/-/g, " "), [CUR]), "recovery code verifies with spaces");
ok(!verifyRecoveryCodeHash(stored, generateRecoveryCode(), [CUR]), "wrong recovery code fails");
ok(!verifyRecoveryCodeHash(stored, rc, [OLD]), "recovery code fails under a wrong secret (pepper)");
ok(verifyRecoveryCodeHash(hashRecoveryCode(rc, OLD), rc, [CUR, OLD]), "code peppered under SESSION_SECRET_OLD verifies during rotation");
ok(!verifyRecoveryCodeHash(hashRecoveryCode(rc, OLD), rc, [CUR]), "old-pepper code fails once SESSION_SECRET_OLD is removed");
ok(!verifyRecoveryCodeHash("hmac1:bad:xyz", rc, [CUR]) && !verifyRecoveryCodeHash("", rc, [CUR]), "malformed stored recovery hash fails closed");
const legacyCode = "AB3D-EF7"; // pre-change format could contain - and _
const legacyStored = crypto.createHash("sha256").update(legacyCode).digest("hex");
ok(isLegacyRecoveryHash(legacyStored) && !isLegacyRecoveryHash(stored), "legacy hash format detected");
ok(verifyRecoveryCodeHash(legacyStored, legacyCode.toLowerCase(), [CUR]), "legacy recovery code still verifies (dual verify)");
ok(!verifyRecoveryCodeHash(legacyStored, "AB3D-EF8", [CUR]), "wrong legacy recovery code fails");
ok(recoveryHashesOutdated([legacyStored], CUR) === true, "prompt flag: legacy codes are outdated");
ok(recoveryHashesOutdated([stored], CUR) === false, "prompt flag: current codes are not outdated");
ok(recoveryHashesOutdated([hashRecoveryCode(rc, OLD)], CUR) === true, "prompt flag: old-pepper codes are outdated after rotation");
ok(recoveryHashesOutdated([], CUR) === false, "prompt flag: no codes, no prompt");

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
    ok(recovery.every(x => /^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/.test(x)), "issued recovery codes are 80-bit grouped base32");
    ok(new Set(recovery).size === 8, "issued recovery codes are unique");
    ok(r.json.mfaRecoveryCodesOutdated === false, "no outdated prompt for newly issued codes");

    // Replay: the code that enabled MFA must not work again for login.
    await c.req("/api/auth/logout", {});
    r = await c.req("/api/auth/login", { email: "mfa@example.com", password: pw, mfaCode: enableCode });
    ok(r.status === 401 && r.json.code === "mfa_required", "enabling TOTP code cannot be replayed at login");
    r = await c.req("/api/auth/login", { email: "mfa@example.com", password: pw, mfaCode: "AAAA-AAAA-AAAA-AAAA" === recovery[0] ? "BBBB-BBBB-BBBB-BBBB" : "AAAA-AAAA-AAAA-AAAA" });
    ok(r.status === 401, "wrong recovery code rejected at login");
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

    // Regeneration replaces all codes; old ones stop working.
    r = await c.req("/api/account", { action: "mfa-regenerate-recovery-codes", password: pw, code: wrongCode });
    ok(r.status === 401, "regeneration rejected with wrong code");
    r = await c.req("/api/account", { action: "mfa-regenerate-recovery-codes", password: pw, code: recovery2[1] });
    ok(r.status === 200 && r.json.recoveryCodes.length === 8, "regeneration with a recovery code issues 8 new codes");
    const recovery3 = r.json.recoveryCodes.slice();
    r = await c.req("/api/account", { action: "mfa-disable", password: pw, code: recovery2[2] });
    ok(r.status === 401, "regeneration invalidates previous recovery codes");

    // Disabling: password alone is not enough.
    r = await c.req("/api/account", { action: "mfa-disable", password: pw });
    ok(r.status === 401, "mfa-disable rejected without code");
    r = await c.req("/api/account", { action: "mfa-disable", password: pw, code: recovery3[0] });
    ok(r.status === 200, "mfa-disable accepted with password + recovery code");
    r = await c.req("/api/me");
    ok(r.json.user && r.json.user.mfaEnabled === false, "MFA disabled");
    console.log(`\n${passed} assertions passed`);
  } finally { child.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
}

async function legacyMain() {
  // Seeded legacy account: bare SHA-256 recovery hashes (pre-change).
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-mfa-legacy-"));
  const port = 3512;
  const dataFile = path.join(tmp, "data.json");
  const sha = (v) => crypto.createHash("sha256").update(v).digest("hex");
  const legacy = ["AB3D-EF7", "ZX9Y8W7V", "QW12ER34", "TY56UI78"];
  const salt = crypto.randomBytes(16);
  const pwHash = `scrypt$16384$8$1$${salt.toString("base64")}$${crypto.scryptSync(pw2, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString("base64")}`;
  const user = { id: "u-legacy", email: "legacy@example.com", passwordHash: pwHash, createdAt: new Date().toISOString(), emailVerified: true, usage: {}, memory: { enabled: true, notes: [] }, workflows: [], schedules: [], scheduleInbox: [], mfa: { enabled: true, secretEnc: "v1:bad", recoveryHashes: legacy.map(sha) } };
  fs.writeFileSync(dataFile, JSON.stringify({ schemaVersion: 1, users: [user], sessions: [], demoUsage: {}, webhookEvents: [] }));
  const child = spawn(process.execPath, ["server.js"], { cwd: path.join(__dirname, ".."), env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: dataFile, SESSION_SECRET: "test-session-secret-at-least-32-chars-long" }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    const c = new Client(port); await c.req("/api/me");
    let r = await c.req("/api/auth/login", { email: "legacy@example.com", password: pw2, mfaCode: legacy[0].toLowerCase() });
    ok(r.status === 200, "legacy recovery code logs in once");
    ok(r.json.user.mfaRecoveryCodesOutdated === true, "prompt flag set for legacy codes in account status");
    r = await c.req("/api/me");
    ok(r.json.user.mfaRecoveryCodesOutdated === true, "prompt flag set via /api/me");
    await c.req("/api/auth/logout", {});
    r = await c.req("/api/auth/login", { email: "legacy@example.com", password: pw2, mfaCode: legacy[0] });
    ok(r.status === 401, "legacy recovery code is single-use");
    r = await c.req("/api/auth/login", { email: "legacy@example.com", password: pw2, mfaCode: legacy[1] });
    ok(r.status === 200, "second legacy recovery code still works");
    r = await c.req("/api/account", { action: "mfa-regenerate-recovery-codes", password: pw2, code: legacy[2] });
    ok(r.status === 200 && r.json.recoveryCodes.length === 8 && r.json.recoveryCodes.every(x => /^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/.test(x)), "regeneration issues new-format codes");
    const fresh = r.json.recoveryCodes.slice();
    r = await c.req("/api/me");
    ok(r.json.user.mfaRecoveryCodesOutdated === false, "prompt flag cleared after regeneration");
    const { makeStoreKeyring, decryptStorePayload } = require("../lib/store-crypto");
    const saved = JSON.parse(decryptStorePayload(makeStoreKeyring("test-session-secret-at-least-32-chars-long", null), fs.readFileSync(dataFile, "utf8")).plaintext);
    const hashes = saved.users[0].mfa.recoveryHashes;
    ok(hashes.length === 8 && hashes.every(h => /^hmac1:[A-Za-z0-9_-]{16}:[0-9a-f]{64}$/.test(h)), "regenerated codes stored as HMAC, no legacy hashes left");
    ok(!hashes.some(h => fresh.some(code => h.includes(sha(code)) || h.includes(sha(code.replace(/-/g, ""))))), "stored HMACs are not plain SHA-256 of the codes");
    await c.req("/api/auth/logout", {});
    r = await c.req("/api/auth/login", { email: "legacy@example.com", password: pw2, mfaCode: legacy[3] });
    ok(r.status === 401, "regeneration invalidates remaining old codes");
    r = await c.req("/api/auth/login", { email: "legacy@example.com", password: pw2, mfaCode: fresh[0].toLowerCase().replace(/-/g, "") });
    ok(r.status === 200, "new recovery code logs in (lowercase, no hyphens)");
  } finally { child.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
}
const pw2 = "correct-horse-99";
main().then(legacyMain).then(() => console.log(`\n${passed} assertions passed (total)`)).catch((err) => { console.error(err); process.exit(1); });
