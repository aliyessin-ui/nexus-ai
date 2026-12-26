"use strict";
// Whole-store encryption at rest (AES-256-GCM envelope).
//
// The entire store payload (the JSON text that used to be written in
// plaintext: emails, tasks, memory notes, schedules, sessions, …) is
// encrypted as one envelope:
//   sahbi-store:v1:<kid>:<iv>:<tag>:<ciphertext>   (base64url parts)
// kid is a short fingerprint of the derived key (never the secret), in
// the same style as the per-secret v2 ciphertexts, and is bound into
// the AAD together with the format version. A fresh random 96-bit IV is
// used for every save.
//
// Key derivation: HKDF-SHA256 over SESSION_SECRET with the dedicated
// info string "sahbi-store-v1", so the store key is cryptographically
// separate from the per-secret keys (different HKDF info) even though
// both come from SESSION_SECRET. SESSION_SECRET_OLD (optional) is
// accepted for decrypt only, so the store re-encrypts under the new
// secret on the first load after a rotation (see SECURITY.md).
//
// Fail closed: a tampered envelope, an unknown kid, or a missing/wrong
// secret throws StoreDecryptError. Callers must NOT quarantine-and-start
// -empty on that error — that would silently lose every account. Plain
// JSON corruption is a different failure and keeps the old quarantine /
// backup behaviour in the adapters.
const crypto = require("node:crypto");

const STORE_ENVELOPE_PREFIX = "sahbi-store:v1:";
const STORE_HKDF_INFO = "sahbi-store-v1";

class StoreDecryptError extends Error {
  constructor(message) {
    super(message);
    this.name = "StoreDecryptError";
    this.code = "STORE_DECRYPT_FAILED";
  }
}

function deriveStoreKey(sessionSecret) {
  return Buffer.from(crypto.hkdfSync(
    "sha256", String(sessionSecret), "sahbi-store", STORE_HKDF_INFO, 32
  ));
}
function storeKeyEntry(sessionSecret) {
  const key = deriveStoreKey(sessionSecret);
  // 96-bit fingerprint of the derived key: identifies which key
  // encrypted the store without revealing the secret or the key.
  const kid = crypto.createHash("sha256").update("sahbi-store-kid-v1\0").update(key).digest("base64url").slice(0, 16);
  return { kid, key };
}
function makeStoreKeyring(currentSecret, oldSecret) {
  const current = storeKeyEntry(currentSecret);
  const entries = [current];
  if (oldSecret && String(oldSecret) !== String(currentSecret)) {
    const old = storeKeyEntry(oldSecret);
    if (old.kid !== current.kid) entries.push(old);
  }
  return { current, entries };
}
function isEncryptedStorePayload(raw) {
  return typeof raw === "string" && raw.trimStart().startsWith(STORE_ENVELOPE_PREFIX);
}
function encryptStorePayload(keyring, plaintext) {
  const { kid, key } = keyring.current;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(`${STORE_ENVELOPE_PREFIX}${kid}`, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [STORE_ENVELOPE_PREFIX.slice(0, -1), kid, iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(":");
}
// Returns { plaintext, needsReencrypt } — needsReencrypt is true when the
// envelope was encrypted under SESSION_SECRET_OLD, so the caller should
// re-save (re-encrypting under the current secret) right away.
// Throws StoreDecryptError on tampering, unknown kid, or wrong/missing key.
function decryptStorePayload(keyring, stored) {
  if (!keyring) {
    throw new StoreDecryptError(
      "Store is encrypted but SESSION_SECRET is not set (or too short in production). " +
      "Refusing to start empty or overwrite it: set SESSION_SECRET to the secret the store was encrypted with."
    );
  }
  const parts = String(stored || "").trim().split(":");
  // sahbi-store : v1 : kid : iv : tag : ct
  if (parts.length !== 6 || parts[0] !== "sahbi-store" || parts[1] !== "v1" || !/^[A-Za-z0-9_-]{16}$/.test(parts[2])) {
    throw new StoreDecryptError("Store encryption envelope is malformed. Refusing to start empty or overwrite it.");
  }
  const entry = keyring.entries.find((e) => e.kid === parts[2]);
  if (!entry) {
    throw new StoreDecryptError(
      "Store was encrypted under a different SESSION_SECRET (unknown key id). " +
      "Refusing to start empty or overwrite it: restore the previous secret as SESSION_SECRET_OLD to rotate, or set SESSION_SECRET back."
    );
  }
  const [, , kid, ivPart, tagPart, ctPart] = parts;
  if (!/^[A-Za-z0-9_-]+$/.test(ivPart) || !/^[A-Za-z0-9_-]+$/.test(tagPart) || !/^[A-Za-z0-9_-]*$/.test(ctPart)) {
    throw new StoreDecryptError("Store encryption envelope is malformed. Refusing to start empty or overwrite it.");
  }
  const iv = Buffer.from(ivPart, "base64url");
  const tag = Buffer.from(tagPart, "base64url");
  if (iv.length !== 12 || tag.length !== 16) {
    throw new StoreDecryptError("Store encryption envelope is malformed. Refusing to start empty or overwrite it.");
  }
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", entry.key, iv);
    decipher.setAAD(Buffer.from(`${STORE_ENVELOPE_PREFIX}${kid}`, "utf8"));
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(Buffer.from(ctPart, "base64url")), decipher.final()]).toString("utf8");
    return { plaintext, needsReencrypt: entry.kid !== keyring.current.kid };
  } catch {
    throw new StoreDecryptError(
      "Store decryption failed (tampered data or wrong SESSION_SECRET). " +
      "Refusing to start empty or overwrite it: check SESSION_SECRET / SESSION_SECRET_OLD, or restore an encrypted backup."
    );
  }
}

// Decide whether the store is encrypted, from operator configuration.
// - SESSION_SECRET set (>= 32 chars in production): encrypt.
// - Production without a valid secret: throw — never write user data in
//   plaintext in production, and never silently downgrade an encrypted
//   store. The operator must set SESSION_SECRET (>= 32 chars).
//   Production here means NODE_ENV=production or an https
//   PUBLIC_BASE_URL (see lib/session-secret.js).
// - Development/test without a secret: plaintext with a loud warning,
//   so a fresh local checkout still runs with zero configuration. An
//   already-encrypted store still fails closed (decryptStorePayload).
function resolveStoreCrypto({ secret, oldSecret, production }) {
  const current = typeof secret === "string" ? secret.trim() : "";
  let old = typeof oldSecret === "string" ? oldSecret.trim() : "";
  if (!current || (production && current.length < 32)) {
    if (production) {
      const err = new Error(
        "SESSION_SECRET (at least 32 characters) is required in production (NODE_ENV=production or an https PUBLIC_BASE_URL): the account store is encrypted at rest with a key derived from it. " +
        "Set SESSION_SECRET and restart. Refusing to run with a plaintext store in production."
      );
      err.code = "STORE_SECRET_REQUIRED";
      throw err;
    }
    return {
      keyring: null,
      encrypted: false,
      warning: "WARNING: SESSION_SECRET is not set, so the account store is stored in PLAINTEXT (development only). Set SESSION_SECRET (at least 32 characters) to encrypt it at rest; production requires it.",
    };
  }
  // The old secret only ever decrypts; in production it must meet the
  // same length floor it had when current, otherwise it is ignored and
  // an old-key store fails closed rather than downgrading.
  if (old && production && old.length < 32) old = "";
  return {
    keyring: makeStoreKeyring(current, old || null),
    encrypted: true,
    warning: !production && current.length < 32
      ? "WARNING: SESSION_SECRET is shorter than 32 characters; the store is encrypted with it, but production requires at least 32 characters."
      : null,
  };
}

module.exports = {
  STORE_ENVELOPE_PREFIX,
  StoreDecryptError,
  deriveStoreKey,
  storeKeyEntry,
  makeStoreKeyring,
  isEncryptedStorePayload,
  encryptStorePayload,
  decryptStorePayload,
  resolveStoreCrypto,
};
