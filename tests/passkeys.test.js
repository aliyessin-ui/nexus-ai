"use strict";
/* Passkeys/WebAuthn: synthetic authenticator (ES256 + RS256) against
   lib/webauthn.js directly and against the real server endpoints.
   Covers fmt=none + packed self attestation, tampered
   signature/challenge/origin/RP, missing user verification, sign-count
   regression (clone detection), malformed-CBOR rejection, challenge
   single-use + binding, MFA interaction, and removal. */
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { decodeCbor, verifyRegistration, verifyAssertion, WebAuthnError } = require("../lib/webauthn");
const { totpCode } = require("../lib/mfa");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
function throwsCode(fn, code, name) {
  try { fn(); } catch (err) {
    ok(err instanceof WebAuthnError && (!code || err.code === code), `${name} (code=${err && err.code})`);
    return;
  }
  ok(false, `${name} (did not throw)`);
}

// --- minimal CBOR encoder (test-only) ---
function cborHead(major, arg) {
  if (arg < 24) return Buffer.from([(major << 5) | arg]);
  if (arg < 256) return Buffer.from([(major << 5) | 24, arg]);
  if (arg < 65536) { const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(arg, 1); return b; }
  const b = Buffer.alloc(5); b[0] = (major << 5) | 26; b.writeUInt32BE(arg, 1); return b;
}
function cbor(value) {
  if (typeof value === "number") {
    if (!Number.isInteger(value)) throw new Error("test encoder: integers only");
    return value >= 0 ? cborHead(0, value) : cborHead(1, -1 - value);
  }
  if (typeof value === "string") { const b = Buffer.from(value, "utf8"); return Buffer.concat([cborHead(3, b.length), b]); }
  if (Buffer.isBuffer(value)) return Buffer.concat([cborHead(2, value.length), value]);
  if (Array.isArray(value)) return Buffer.concat([cborHead(4, value.length), ...value.map(cbor)]);
  if (value instanceof Map) {
    const parts = [cborHead(5, value.size)];
    for (const [k, v] of value) parts.push(cbor(k), cbor(v));
    return Buffer.concat(parts);
  }
  throw new Error("test encoder: unsupported value");
}
const b64url = (buf) => Buffer.from(buf).toString("base64url");
const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest();

// --- synthetic authenticator ---
class SyntheticAuthenticator {
  constructor(kind = "ES256") {
    this.kind = kind;
    this.credentialId = crypto.randomBytes(32);
    if (kind === "ES256") {
      const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
      this.privateKey = privateKey;
      const jwk = publicKey.export({ format: "jwk" });
      this.cose = new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]]);
    } else {
      const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
      this.privateKey = privateKey;
      const jwk = publicKey.export({ format: "jwk" });
      this.cose = new Map([[1, 3], [3, -257], [-1, Buffer.from(jwk.n, "base64url")], [-2, Buffer.from(jwk.e, "base64url")]]);
    }
  }
  sign(bytes) {
    return this.kind === "ES256"
      ? crypto.sign("sha256", bytes, { key: this.privateKey, dsaEncoding: "der" })
      : crypto.sign("sha256", bytes, { key: this.privateKey, padding: crypto.constants.RSA_PKCS1_PADDING });
  }
  authData({ rpId, signCount = 1, flags = 0x01 | 0x04, attested = false }) {
    const head = Buffer.alloc(37);
    sha256(Buffer.from(rpId)).copy(head, 0);
    head[32] = attested ? flags | 0x40 : flags;
    head.writeUInt32BE(signCount, 33);
    if (!attested) return head;
    const credLen = Buffer.alloc(2); credLen.writeUInt16BE(this.credentialId.length, 0);
    return Buffer.concat([head, Buffer.alloc(16), credLen, this.credentialId, cbor(this.cose)]);
  }
  clientData(type, challenge, origin, extra = {}) {
    return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false, ...extra }));
  }
  registration({ challenge, origin, rpId, fmt = "none", signCount = 1, flags }) {
    const authData = this.authData({ rpId, signCount, flags, attested: true });
    const clientDataJSON = this.clientData("webauthn.create", challenge, origin);
    let attStmt = new Map();
    if (fmt === "packed") {
      attStmt = new Map([["alg", this.kind === "ES256" ? -7 : -257],
        ["sig", this.sign(Buffer.concat([authData, sha256(clientDataJSON)]))]]);
    }
    const attestationObject = cbor(new Map([["fmt", fmt], ["attStmt", attStmt], ["authData", authData]]));
    return { attestationObject, clientDataJSON };
  }
  assertion({ challenge, origin, rpId, signCount = 2, flags, userHandle = null }) {
    const authData = this.authData({ rpId, signCount, flags });
    const clientDataJSON = this.clientData("webauthn.get", challenge, origin);
    return {
      authenticatorData: authData, clientDataJSON,
      signature: this.sign(Buffer.concat([authData, sha256(clientDataJSON)])),
      userHandle,
    };
  }
}

const RP = "localhost", ORIGIN = "http://localhost:3521", CH = b64url(crypto.randomBytes(32));

// --- unit: registration + assertion, ES256 fmt=none ---
const auth = new SyntheticAuthenticator("ES256");
const reg = verifyRegistration(auth.registration({ challenge: CH, origin: ORIGIN, rpId: RP }),
  { challenge: CH, origin: ORIGIN, rpId: RP });
ok(reg.alg === -7 && reg.publicKeyJwk.kty === "EC" && reg.signCount === 1, "ES256 fmt=none registration verifies");
ok(/^[0-9a-f]{64}$/.test(reg.credentialIdHash), "credential ID hashed for indexing");
const stored = { alg: reg.alg, publicKeyJwk: reg.publicKeyJwk, signCount: reg.signCount };
const assertion = auth.assertion({ challenge: CH, origin: ORIGIN, rpId: RP, signCount: 2 });
const verified = verifyAssertion(assertion, stored, { challenge: CH, origin: ORIGIN, rpId: RP });
ok(verified.signCount === 2, "ES256 assertion verifies, sign count advances");

// --- unit: packed self attestation (ES256) ---
const packed = verifyRegistration(auth.registration({ challenge: CH, origin: ORIGIN, rpId: RP, fmt: "packed" }),
  { challenge: CH, origin: ORIGIN, rpId: RP });
ok(packed.credentialIdHash === reg.credentialIdHash, "packed self-attestation verifies");

// --- unit: RS256 ---
const rsa = new SyntheticAuthenticator("RS256");
const rsaReg = verifyRegistration(rsa.registration({ challenge: CH, origin: ORIGIN, rpId: RP }),
  { challenge: CH, origin: ORIGIN, rpId: RP });
ok(rsaReg.alg === -257 && rsaReg.publicKeyJwk.kty === "RSA", "RS256 registration verifies");
ok(verifyAssertion(rsa.assertion({ challenge: CH, origin: ORIGIN, rpId: RP, signCount: 5 }),
  { alg: rsaReg.alg, publicKeyJwk: rsaReg.publicKeyJwk, signCount: 1 },
  { challenge: CH, origin: ORIGIN, rpId: RP }).signCount === 5, "RS256 assertion verifies");

// --- unit: tampering is rejected ---
const tamperedSig = { ...assertion, signature: Buffer.from(assertion.signature) };
tamperedSig.signature[tamperedSig.signature.length - 1] ^= 0xff;
throwsCode(() => verifyAssertion(tamperedSig, stored, { challenge: CH, origin: ORIGIN, rpId: RP }),
  "signature_invalid", "tampered signature rejected");
throwsCode(() => verifyAssertion(assertion, stored, { challenge: b64url(crypto.randomBytes(32)), origin: ORIGIN, rpId: RP }),
  "challenge_mismatch", "wrong challenge rejected");
throwsCode(() => verifyAssertion(auth.assertion({ challenge: CH, origin: "https://evil.example", rpId: RP }),
  stored, { challenge: CH, origin: ORIGIN, rpId: RP }), "origin_mismatch", "cross-origin assertion rejected");
throwsCode(() => verifyAssertion(auth.assertion({ challenge: CH, origin: ORIGIN, rpId: "evil.example" }),
  stored, { challenge: CH, origin: ORIGIN, rpId: RP }), "rp_mismatch", "RP ID mismatch rejected");
throwsCode(() => verifyAssertion(auth.assertion({ challenge: CH, origin: ORIGIN, rpId: RP, flags: 0x01 }),
  stored, { challenge: CH, origin: ORIGIN, rpId: RP }), "user_verification", "missing user verification rejected");
throwsCode(() => verifyAssertion(auth.assertion({ challenge: CH, origin: ORIGIN, rpId: RP, flags: 0x04 }),
  stored, { challenge: CH, origin: ORIGIN, rpId: RP }), "user_presence", "missing user presence rejected");
const crossOrigin = auth.assertion({ challenge: CH, origin: ORIGIN, rpId: RP });
crossOrigin.clientDataJSON = auth.clientData("webauthn.get", CH, ORIGIN, { crossOrigin: true });
throwsCode(() => verifyAssertion(crossOrigin, stored, { challenge: CH, origin: ORIGIN, rpId: RP }),
  "cross_origin", "crossOrigin=true rejected");
throwsCode(() => verifyRegistration(auth.registration({ challenge: CH, origin: ORIGIN, rpId: RP, fmt: "tpm" }),
  { challenge: CH, origin: ORIGIN, rpId: RP }), "attestation_fmt", "unsupported attestation format rejected");
const badPacked = auth.registration({ challenge: CH, origin: ORIGIN, rpId: RP, fmt: "packed" });
// Corrupt one byte inside the attestation object (signature region).
badPacked.attestationObject = Buffer.from(badPacked.attestationObject);
badPacked.attestationObject[badPacked.attestationObject.length - 40] ^= 0xff;
throwsCode(() => verifyRegistration(badPacked, { challenge: CH, origin: ORIGIN, rpId: RP }),
  null, "corrupted packed attestation rejected");

// --- unit: sign-count clone detection ---
throwsCode(() => verifyAssertion(auth.assertion({ challenge: CH, origin: ORIGIN, rpId: RP, signCount: 2 }),
  { ...stored, signCount: 2 }, { challenge: CH, origin: ORIGIN, rpId: RP }),
  "sign_count_regression", "non-advancing sign count flagged as clone");
throwsCode(() => verifyAssertion(auth.assertion({ challenge: CH, origin: ORIGIN, rpId: RP, signCount: 1 }),
  { ...stored, signCount: 9 }, { challenge: CH, origin: ORIGIN, rpId: RP }),
  "sign_count_regression", "regressed sign count flagged as clone");
ok(verifyAssertion(auth.assertion({ challenge: CH, origin: ORIGIN, rpId: RP, signCount: 0 }),
  { ...stored, signCount: 0 }, { challenge: CH, origin: ORIGIN, rpId: RP }).signCount === 0,
  "zero counter (synced passkey) accepted");

// --- unit: malformed CBOR is fuzz-safe ---
throwsCode(() => decodeCbor(Buffer.from([0xa1, 0x61, 0x61])), "cbor_truncated", "truncated CBOR rejected");
throwsCode(() => decodeCbor(Buffer.from([0x9f, 0x01, 0xff])), "cbor_reserved", "indefinite-length CBOR rejected");
throwsCode(() => decodeCbor(Buffer.concat([cbor(new Map([["a", 1]])), Buffer.from([0x00])])),
  "cbor_trailing", "trailing CBOR bytes rejected");
throwsCode(() => decodeCbor(Buffer.from([0xa2, 0x61, 0x61, 0x01, 0x61, 0x61, 0x02])),
  "cbor_duplicate_key", "duplicate map keys rejected");
let deep = Buffer.from([0x01]);
for (let i = 0; i < 30; i++) deep = Buffer.concat([Buffer.from([0x81]), deep]);
throwsCode(() => decodeCbor(deep), "cbor_depth", "deeply nested CBOR rejected");
throwsCode(() => decodeCbor(Buffer.from([0x5a, 0xff, 0xff, 0xff, 0xff])), "cbor_truncated",
  "oversized byte-string length rejected without allocating");
throwsCode(() => decodeCbor(Buffer.alloc(70 * 1024, 0x00)), "cbor_size", "oversized CBOR input rejected");
throwsCode(() => decodeCbor(Buffer.from([0xc0, 0x00])), "cbor_major", "tagged CBOR rejected");
for (let i = 0; i < 200; i++) {
  const junk = crypto.randomBytes(1 + Math.floor(Math.random() * 200));
  try { decodeCbor(junk); } catch (err) { if (!(err instanceof WebAuthnError)) throw err; }
}
ok(true, "200 random CBOR inputs never crash the parser");

// --- integration against the real server ---
class Client {
  constructor(port) { this.base = `http://localhost:${port}`; this.cookies = {}; this.csrf = ""; }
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
function credPayload(authenticator, response) {
  const out = { id: b64url(authenticator.credentialId), type: "public-key", response: {} };
  for (const [k, v] of Object.entries(response)) out.response[k] = Buffer.isBuffer(v) ? b64url(v) : v;
  return out;
}
async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-passkeys-"));
  const port = 3521;
  const child = spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port),
      DATA_FILE: path.join(tmp, "data.json"),
      SESSION_SECRET: "test-session-secret-at-least-32-chars-long",
      PUBLIC_BASE_URL: `http://localhost:${port}` },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://localhost:${port}/api/health`); if (r.ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    const health = await (await fetch(`http://localhost:${port}/api/health`)).json();
    ok(health.passkeysConfigured === true, "health reports passkeys configured");
    const pw = "correct-horse-99";
    const c = new Client(port);
    await c.req("/api/me");
    let r = await c.req("/api/auth/passkey/register-options", { password: pw });
    ok(r.status === 401, "register-options requires login");
    r = await c.req("/api/auth/register", { email: "passkey@example.com", password: pw });
    ok(r.status === 201, "register account");
    const userId = r.json.user.id;
    ok(r.json.user.passkeyCount === 0, "passkeyCount starts at 0");
    r = await c.req("/api/auth/passkey/register-options", { password: "wrong-password-1" });
    ok(r.status === 401, "register-options requires current password");
    r = await c.req("/api/auth/passkey/register-options", { password: pw });
    ok(r.status === 200 && r.json.publicKey.rp.id === "localhost" &&
       r.json.publicKey.authenticatorSelection.userVerification === "required" &&
       r.json.publicKey.attestation === "none", "register-options: RP from PUBLIC_BASE_URL, UV required");
    const device = new SyntheticAuthenticator("ES256");
    const regPayload = device.registration({ challenge: r.json.publicKey.challenge, origin: ORIGIN, rpId: RP, signCount: 1 });
    const verifyBody = { challengeId: r.json.challengeId, password: pw, credential: credPayload(device, regPayload) };
    r = await c.req("/api/auth/passkey/register-verify", verifyBody);
    ok(r.status === 201 && r.json.passkeys.length === 1, "passkey registered");
    const passkeyId = r.json.passkey.id;
    r = await c.req("/api/auth/passkey/register-verify", verifyBody);
    ok(r.status === 400, "registration challenge cannot be replayed");
    r = await c.req("/api/account", { action: "passkey-list" });
    ok(r.status === 200 && r.json.passkeys.length === 1 && !JSON.stringify(r.json).includes("publicKeyJwk"),
      "passkey list exposes no key material");
    r = await c.req("/api/account", { action: "export" });
    ok(r.status === 200 && !("passkeys" in r.json.account), "account export strips passkeys");

    // Duplicate credential cannot bind to a second account.
    const c2 = new Client(port); await c2.req("/api/me");
    r = await c2.req("/api/auth/register", { email: "other@example.com", password: pw });
    ok(r.status === 201, "second account registers");
    r = await c2.req("/api/auth/passkey/register-options", { password: pw });
    const dupPayload = device.registration({ challenge: r.json.publicKey.challenge, origin: ORIGIN, rpId: RP, signCount: 1 });
    r = await c2.req("/api/auth/passkey/register-verify",
      { challengeId: r.json.challengeId, password: pw, credential: credPayload(device, dupPayload) });
    ok(r.status === 400, "same credential cannot register to another account");

    // Usernameless login.
    await c.req("/api/auth/logout", {});
    r = await c.req("/api/auth/passkey/login-options", {});
    ok(r.status === 200 && !("allowCredentials" in r.json.publicKey) && r.json.publicKey.rpId === "localhost",
      "login-options is usernameless (no allowCredentials)");
    const loginAssertion = device.assertion({ challenge: r.json.publicKey.challenge, origin: ORIGIN, rpId: RP, signCount: 2, userHandle: Buffer.from(userId) });
    const loginBody = { challengeId: r.json.challengeId, credential: credPayload(device, loginAssertion) };
    // Challenge binding: another browser (different CSRF cookie) cannot use it.
    const stranger = new Client(port); await stranger.req("/api/me");
    r = await stranger.req("/api/auth/passkey/login-verify", loginBody);
    ok(r.status === 401, "login challenge bound to the issuing browser");
    r = await c.req("/api/auth/passkey/login-verify", loginBody);
    ok(r.status === 401, "consumed login challenge cannot be replayed");
    r = await c.req("/api/auth/passkey/login-options", {});
    const good = device.assertion({ challenge: r.json.publicKey.challenge, origin: ORIGIN, rpId: RP, signCount: 2, userHandle: Buffer.from(userId) });
    r = await c.req("/api/auth/passkey/login-verify", { challengeId: r.json.challengeId, credential: credPayload(device, good) });
    ok(r.status === 200 && r.json.user.email === "passkey@example.com", "passkey login succeeds");
    await c.req("/api/auth/logout", {});

    // Tampered signature + sign-count regression over HTTP.
    r = await c.req("/api/auth/passkey/login-options", {});
    const bad = device.assertion({ challenge: r.json.publicKey.challenge, origin: ORIGIN, rpId: RP, signCount: 3 });
    bad.signature = Buffer.from(bad.signature); bad.signature[10] ^= 0xff;
    r = await c.req("/api/auth/passkey/login-verify", { challengeId: r.json.challengeId, credential: credPayload(device, bad) });
    ok(r.status === 401, "tampered assertion signature rejected over HTTP");
    r = await c.req("/api/auth/passkey/login-options", {});
    const clone = device.assertion({ challenge: r.json.publicKey.challenge, origin: ORIGIN, rpId: RP, signCount: 2 });
    r = await c.req("/api/auth/passkey/login-verify", { challengeId: r.json.challengeId, credential: credPayload(device, clone) });
    ok(r.status === 401, "sign-count regression rejected over HTTP (clone detection)");
    r = await c.req("/api/auth/passkey/login-options", {});
    const evilOrigin = device.assertion({ challenge: r.json.publicKey.challenge, origin: "https://evil.example", rpId: RP, signCount: 3 });
    r = await c.req("/api/auth/passkey/login-verify", { challengeId: r.json.challengeId, credential: credPayload(device, evilOrigin) });
    ok(r.status === 401, "wrong-origin assertion rejected over HTTP");
    r = await c.req("/api/auth/passkey/login-options", {});
    const legit = device.assertion({ challenge: r.json.publicKey.challenge, origin: ORIGIN, rpId: RP, signCount: 3 });
    r = await c.req("/api/auth/passkey/login-verify", { challengeId: r.json.challengeId, credential: credPayload(device, legit) });
    ok(r.status === 200, "legitimate advancing counter still logs in after clone flag");

    // MFA interaction: passkey (UV) satisfies MFA; removal needs password+MFA.
    r = await c.req("/api/account", { action: "mfa-setup", password: pw });
    ok(r.status === 200 && r.json.secret, "MFA setup");
    const secret = r.json.secret;
    r = await c.req("/api/account", { action: "mfa-enable", password: pw, code: totpCode(secret) });
    ok(r.status === 200 && r.json.recoveryCodes.length === 8, "MFA enabled");
    const recovery = r.json.recoveryCodes.slice();
    await c.req("/api/auth/logout", {});
    r = await c.req("/api/auth/login", { email: "passkey@example.com", password: pw });
    ok(r.status === 401 && r.json.code === "mfa_required", "password login still requires MFA");
    r = await c.req("/api/auth/passkey/login-options", {});
    const uvLogin = device.assertion({ challenge: r.json.publicKey.challenge, origin: ORIGIN, rpId: RP, signCount: 4 });
    r = await c.req("/api/auth/passkey/login-verify", { challengeId: r.json.challengeId, credential: credPayload(device, uvLogin) });
    ok(r.status === 200, "UV passkey login satisfies MFA (no TOTP demanded)");
    r = await c.req("/api/account", { action: "passkey-remove", passkeyId, password: "wrong-password-1", code: recovery[0] });
    ok(r.status === 401, "removal requires current password");
    r = await c.req("/api/account", { action: "passkey-remove", passkeyId, password: pw });
    ok(r.status === 401 && r.json.code === "mfa_required", "removal requires MFA code when MFA is on");
    r = await c.req("/api/account", { action: "passkey-remove", passkeyId, password: pw, code: recovery[0] });
    ok(r.status === 200 && r.json.passkeys.length === 0, "passkey removed with password + MFA");
    await c.req("/api/auth/logout", {});
    r = await c.req("/api/auth/passkey/login-options", {});
    const gone = device.assertion({ challenge: r.json.publicKey.challenge, origin: ORIGIN, rpId: RP, signCount: 5 });
    r = await c.req("/api/auth/passkey/login-verify", { challengeId: r.json.challengeId, credential: credPayload(device, gone) });
    ok(r.status === 401, "removed passkey can no longer sign in");
    console.log(`\n${passed} assertions passed`);
  } finally { child.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
}
main().catch((err) => { console.error(err); process.exit(1); });
