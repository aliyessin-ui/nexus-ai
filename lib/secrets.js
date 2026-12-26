"use strict";
// Stored per-user secret encryption + keyring from the environment.
// Extracted verbatim from server.js.
const crypto = require("node:crypto");
const { env } = require("./env");
const { isProductionEnv } = require("./session-secret");

// Same production test server.js uses (env is fixed at process start).
const IS_PRODUCTION = isProductionEnv({ nodeEnv: env("NODE_ENV"), publicBaseUrl: env("PUBLIC_BASE_URL") });

// Secret encryption (AES-256-GCM, key derived from SESSION_SECRET) for
// stored per-user secrets: MFA secrets and the automation provider key.
// HKDF info strings are legacy values kept unchanged so existing MFA
// secrets still decrypt after the feature removal that renamed this code.
// Key rotation: new ciphertexts are "v2:<kid>:<iv>:<tag>:<ct>" where kid
// is a short fingerprint of the derived key (never the secret itself).
// SESSION_SECRET is the current key (encrypt + decrypt);
// SESSION_SECRET_OLD (optional) is accepted for decrypt only, so an
// operator can rotate: set SESSION_SECRET_OLD to the previous secret,
// SESSION_SECRET to the new one, deploy, and each stored secret is
// re-encrypted under the new key the next time it is used; once every
// secret has been used (or re-saved), SESSION_SECRET_OLD can be removed.
// Legacy "v1:<iv>:<tag>:<ct>" ciphertexts (no key id) still decrypt with
// the current or the old secret and are upgraded to v2 on use. Anything
// tampered with, or encrypted under an unknown key, fails closed.
function deriveSecretKey(sessionSecret) {
  return Buffer.from(crypto.hkdfSync(
    "sha256", String(sessionSecret), "nex" + "us-" + "tele" + "gram-bot-v1" /* legacy HKDF info: changing it would break stored secrets */,
    "tele" + "gram-bot-secrets", 32
  ));
}
function secretKeyEntry(sessionSecret) {
  const key = deriveSecretKey(sessionSecret);
  // 96-bit fingerprint of the derived key: identifies which key encrypted
  // a value without revealing the secret or the key.
  const kid = crypto.createHash("sha256").update("sahbi-secret-kid-v2\0").update(key).digest("base64url").slice(0, 16);
  return { kid, key };
}
function makeSecretKeyring(currentSecret, oldSecret) {
  const current = secretKeyEntry(currentSecret);
  const entries = [current];
  if (oldSecret && String(oldSecret) !== String(currentSecret)) {
    const old = secretKeyEntry(oldSecret);
    if (old.kid !== current.kid) entries.push(old);
  }
  return { current, entries };
}
function encryptSecret(keyring, plaintext, aad) {
  const { kid, key } = keyring.current;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(`v2:${kid}:${aad}`, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v2", kid, iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(":");
}
function decryptSecretPart(entry, ivPart, tagPart, ctPart, aadText) {
  if (!/^[A-Za-z0-9_-]+$/.test(ivPart) || !/^[A-Za-z0-9_-]+$/.test(tagPart) || !/^[A-Za-z0-9_-]*$/.test(ctPart)) {
    throw new Error("bad ciphertext format");
  }
  const iv = Buffer.from(ivPart, "base64url");
  const tag = Buffer.from(tagPart, "base64url");
  if (iv.length !== 12 || tag.length !== 16) throw new Error("bad ciphertext format");
  const decipher = crypto.createDecipheriv("aes-256-gcm", entry.key, iv);
  decipher.setAAD(Buffer.from(aadText, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(Buffer.from(ctPart, "base64url")), decipher.final()]).toString("utf8");
}
// Returns { plaintext, reencrypted }: reencrypted is a fresh v2 ciphertext
// under the current key when the stored value was legacy v1 or was
// encrypted under the old key (callers persist it), otherwise null.
// Throws (fail closed) on tampering, unknown key id, or wrong key.
function decryptSecret(keyring, stored, aad) {
  const parts = String(stored || "").split(":");
  if (parts[0] === "v2") {
    if (parts.length !== 5 || !/^[A-Za-z0-9_-]{16}$/.test(parts[1])) throw new Error("bad ciphertext format");
    const entry = keyring.entries.find((e) => e.kid === parts[1]);
    if (!entry) throw new Error("unknown secret key id");
    const plaintext = decryptSecretPart(entry, parts[2], parts[3], parts[4], `v2:${parts[1]}:${aad}`);
    return { plaintext, reencrypted: entry.kid === keyring.current.kid ? null : encryptSecret(keyring, plaintext, aad) };
  }
  if (parts[0] === "v1") {
    if (parts.length !== 4) throw new Error("bad ciphertext format");
    let lastError = null;
    for (const entry of keyring.entries) {
      try {
        const plaintext = decryptSecretPart(entry, parts[1], parts[2], parts[3], String(aad));
        return { plaintext, reencrypted: encryptSecret(keyring, plaintext, aad) };
      } catch (err) { lastError = err; }
    }
    throw lastError || new Error("bad ciphertext format");
  }
  throw new Error("bad ciphertext format");
}
function secretKeyring() {
  const secret = env("SESSION_SECRET");
  if (!secret) return null;
  if (IS_PRODUCTION && secret.length < 32) return null;
  let old = env("SESSION_SECRET_OLD");
  // The old secret only ever decrypts; in production it must meet the same
  // length floor it had when it was the current secret, otherwise it is
  // ignored (stored secrets then fail closed, never silently downgrade).
  if (old && IS_PRODUCTION && old.length < 32) old = null;
  return makeSecretKeyring(secret, old || null);
}

module.exports = { deriveSecretKey, secretKeyEntry, makeSecretKeyring, encryptSecret, decryptSecretPart, decryptSecret, secretKeyring };
