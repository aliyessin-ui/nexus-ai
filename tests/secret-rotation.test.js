"use strict";
// Key rotation for encrypted secrets: v2 ciphertexts carry a key id,
// SESSION_SECRET_OLD decrypts (only) during rotation, legacy v1 still
// decrypts, and values re-encrypt under the current key on use.
const http = require("node:http"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { generateSecret, totpCode } = require("../lib/mfa");
let passed = 0;
function ok(c, n) { if (!c) throw new Error(`FAIL: ${n}`); passed++; console.log(`ok ${passed} - ${n}`); }
function throws(fn, n) { let t = false; try { fn(); } catch { t = true; } ok(t, n); }

// Extract the pure crypto block from server.js (same code the server runs).
const src = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
const pure = src.split("// SECRET_CRYPTO_PURE_START")[1].split("// SECRET_CRYPTO_PURE_END")[0];
const { deriveSecretKey, secretKeyEntry, makeSecretKeyring, encryptSecret, decryptSecret } =
  new Function("crypto", pure + "\nreturn { deriveSecretKey, secretKeyEntry, makeSecretKeyring, encryptSecret, decryptSecret };")(crypto);

const OLD_SECRET = "old-session-secret-at-least-32-chars!!";
const NEW_SECRET = "new-session-secret-at-least-32-chars!!";
const AAD = "user-1:mfa";
const oldRing = makeSecretKeyring(OLD_SECRET, null);
const newRing = makeSecretKeyring(NEW_SECRET, null);
const rotating = makeSecretKeyring(NEW_SECRET, OLD_SECRET);

// Legacy v1 encryption exactly as the pre-rotation code produced it.
function encryptV1(sessionSecret, plaintext, aad) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveSecretKey(sessionSecret), iv);
  cipher.setAAD(Buffer.from(String(aad), "utf8"));
  const ct = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ct.toString("base64url")].join(":");
}

// v2 roundtrip + format.
const v2 = encryptSecret(newRing, "totp-secret-value", AAD);
const parts = v2.split(":");
ok(parts.length === 5 && parts[0] === "v2", "new ciphertexts are v2:<kid>:iv:tag:ct");
ok(parts[1] === newRing.current.kid && /^[A-Za-z0-9_-]{16}$/.test(parts[1]), "kid is a 16-char fingerprint of the current key");
ok(!v2.includes(NEW_SECRET) && parts[1] !== secretKeyEntry(OLD_SECRET).kid, "kid reveals neither the secret nor matches the old key");
ok(Buffer.from(parts[2], "base64url").length === 12 && Buffer.from(parts[3], "base64url").length === 16, "96-bit IV and 128-bit tag");
let d = decryptSecret(newRing, v2, AAD);
ok(d.plaintext === "totp-secret-value" && d.reencrypted === null, "v2 roundtrip, no re-encryption needed");
ok(encryptSecret(newRing, "totp-secret-value", AAD) !== v2, "random IV: same plaintext encrypts differently");

// Legacy v1 under the current secret: decrypts, upgrades to v2.
d = decryptSecret(newRing, encryptV1(NEW_SECRET, "legacy-current", AAD), AAD);
ok(d.plaintext === "legacy-current" && d.reencrypted.startsWith(`v2:${newRing.current.kid}:`), "v1 (current secret) decrypts and re-encrypts to v2/new kid");
ok(decryptSecret(newRing, d.reencrypted, AAD).plaintext === "legacy-current", "upgraded v1 value decrypts under current key alone");

// Legacy v1 under the old secret during rotation.
d = decryptSecret(rotating, encryptV1(OLD_SECRET, "legacy-old", AAD), AAD);
ok(d.plaintext === "legacy-old" && d.reencrypted.startsWith(`v2:${newRing.current.kid}:`), "v1 (old secret) decrypts via SESSION_SECRET_OLD and re-encrypts to new kid");

// v2 under the old key during rotation, then old secret can be removed.
const v2old = encryptSecret(oldRing, "rotated-value", AAD);
d = decryptSecret(rotating, v2old, AAD);
ok(d.plaintext === "rotated-value" && d.reencrypted.startsWith(`v2:${newRing.current.kid}:`), "v2 (old kid) decrypts and re-encrypts to new kid");
ok(decryptSecret(newRing, d.reencrypted, AAD).plaintext === "rotated-value", "re-encrypted value works after SESSION_SECRET_OLD removal");

// Fail closed: wrong key, unknown kid, tampering, wrong AAD, bad format.
throws(() => decryptSecret(newRing, v2old, AAD), "v2 under old key fails without SESSION_SECRET_OLD (unknown kid)");
throws(() => decryptSecret(newRing, encryptV1(OLD_SECRET, "x", AAD), AAD), "v1 under wrong secret fails");
throws(() => decryptSecret(makeSecretKeyring("third-secret-at-least-32-chars-long!!", OLD_SECRET), v2, AAD), "v2 fails under an unrelated current secret");
const flip = (s) => (s[0] === "A" ? "B" : "A") + s.slice(1);
throws(() => decryptSecret(newRing, ["v2", parts[1], parts[2], parts[3], flip(parts[4])].join(":"), AAD), "tampered ciphertext fails");
throws(() => decryptSecret(newRing, ["v2", parts[1], parts[2], flip(parts[3]), parts[4]].join(":"), AAD), "tampered tag fails");
throws(() => decryptSecret(newRing, ["v2", parts[1], flip(parts[2]), parts[3], parts[4]].join(":"), AAD), "tampered IV fails");
throws(() => decryptSecret(rotating, ["v2", oldRing.current.kid, parts[2], parts[3], parts[4]].join(":"), AAD), "swapped kid fails (kid is bound in AAD)");
throws(() => decryptSecret(newRing, v2, "user-2:mfa"), "wrong user AAD fails");
throws(() => decryptSecret(newRing, v2, "user-1:automation-key"), "wrong purpose AAD fails");
throws(() => decryptSecret(newRing, "v3:whatever", AAD), "unknown version fails");
throws(() => decryptSecret(newRing, "v2:short:aa:bb:cc", AAD), "malformed v2 fails");
throws(() => decryptSecret(newRing, "", AAD), "empty stored value fails");
ok(makeSecretKeyring(NEW_SECRET, NEW_SECRET).entries.length === 1, "SESSION_SECRET_OLD equal to current is de-duplicated");

// Integration: an MFA secret stored as v1 under the old secret logs in
// during rotation, is persisted as v2 under the new kid, and keeps
// working after SESSION_SECRET_OLD is removed.
function passwordHash(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$8$1$${salt.toString("base64")}$${hash.toString("base64")}`;
}
async function waitHealth(port) { for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) return; } catch {} await new Promise(r => setTimeout(r, 100)); } throw new Error("server did not start"); }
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
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-rotation-"));
  const port = 3481;
  const dataFile = path.join(tmp, "data.json");
  const totpSecret = generateSecret();
  const user = {
    id: "u-rotate", email: "rotate@example.com", passwordHash: passwordHash("correct-horse-123"),
    plan: "free", subscriptionStatus: "none", currentPeriodEnd: null, createdAt: new Date().toISOString(),
    emailVerified: true, usage: {}, memory: { enabled: true, notes: [] }, workflows: [], schedules: [], scheduleInbox: [],
    mfa: { enabled: true, secretEnc: encryptV1(OLD_SECRET, totpSecret, "u-rotate:mfa"), recoveryHashes: [] },
  };
  fs.writeFileSync(dataFile, JSON.stringify({ schemaVersion: 1, users: [user], sessions: [], demoUsage: {}, webhookEvents: [] }));
  const start = (extraEnv) => spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: dataFile, SESSION_SECRET: NEW_SECRET, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let child = start({ SESSION_SECRET_OLD: OLD_SECRET });
  try {
    await waitHealth(port);
    const c = new Client(port); await c.req("/api/me");
    let r = await c.req("/api/auth/login", { email: "rotate@example.com", password: "correct-horse-123", mfaCode: totpCode(totpSecret) });
    ok(r.status === 200, "MFA login works during rotation (v1 secret under old key)");
    const { makeStoreKeyring: makeStoreRing, decryptStorePayload } = require("../lib/store-crypto");
    const savedRaw = fs.readFileSync(dataFile, "utf8");
    ok(savedRaw.startsWith("sahbi-store:v1:") && !savedRaw.includes("rotate@example.com"), "whole store encrypted at rest during rotation");
    const saved = JSON.parse(decryptStorePayload(makeStoreRing(NEW_SECRET, OLD_SECRET), savedRaw).plaintext);
    const enc = saved.users[0].mfa.secretEnc;
    ok(enc.startsWith(`v2:${newRing.current.kid}:`), "MFA secret re-encrypted to v2/new kid on use and persisted");
    ok(!JSON.stringify(saved).includes(totpSecret), "plaintext TOTP secret never persisted");
  } finally { child.kill("SIGKILL"); }
  await new Promise(r => setTimeout(r, 300));
  child = start({}); // SESSION_SECRET_OLD removed
  try {
    await waitHealth(port);
    const c = new Client(port); await c.req("/api/me");
    const r = await c.req("/api/auth/login", { email: "rotate@example.com", password: "correct-horse-123", mfaCode: totpCode(totpSecret, Date.now() + 30000) });
    ok(r.status === 200, "MFA login still works after SESSION_SECRET_OLD removal");
  } finally { child.kill("SIGKILL"); fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log(`secret-rotation: ${passed} assertions passed`);
}
main().catch(err => { console.error(err); process.exit(1); });
