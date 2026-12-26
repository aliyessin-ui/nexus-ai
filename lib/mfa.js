"use strict";
// TOTP MFA (RFC 6238): base32 secrets, 30s step, 6 digits, SHA-1
// (authenticator-app compatible). Pure functions, unit-tested.
const crypto = require("node:crypto");
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Encode(buffer) {
  let bits = 0, value = 0, out = "";
  for (const byte of buffer) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}
function base32Decode(text) {
  const clean = String(text || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0; const bytes = [];
  for (const ch of clean) {
    value = (value << 5) | BASE32.indexOf(ch); bits += 5;
    if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(bytes);
}
function generateSecret() { return base32Encode(crypto.randomBytes(20)); }
function totpCode(secret, timeMs = Date.now()) {
  const counter = Math.floor(timeMs / 30000);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac("sha1", base32Decode(secret)).update(msg).digest();
  const offset = digest[digest.length - 1] & 15;
  const code = ((digest[offset] & 127) << 24) | (digest[offset + 1] << 16) | (digest[offset + 2] << 8) | digest[offset + 3];
  return String(code % 1000000).padStart(6, "0");
}
// Returns the matched 30s step counter, or null. Callers that accept a
// code must remember the step and reject reuse (replay prevention):
// a code stays valid for up to ~90s with drift, so without this the
// same code could be replayed for login/MFA changes inside the window.
function verifyTotpStep(secret, code, timeMs = Date.now()) {
  const given = String(code || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(given)) return null;
  for (const drift of [-30000, 0, 30000]) {
    const expected = totpCode(secret, timeMs + drift);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(given))) {
      return Math.floor((timeMs + drift) / 30000);
    }
  }
  return null;
}
function verifyTotp(secret, code, timeMs = Date.now()) {
  return verifyTotpStep(secret, code, timeMs) !== null;
}
function otpauthUrl(secret, email) {
  return `otpauth://totp/${encodeURIComponent("Sahbi AI:" + email)}?secret=${secret}&issuer=${encodeURIComponent("Sahbi AI")}&digits=6&period=30`;
}

// --- One-time MFA recovery codes -------------------------------------------
// New codes carry 80 bits of entropy (10 random bytes) shown as grouped
// base32 (XXXX-XXXX-XXXX-XXXX, 16 chars x 5 bits). They are stored only as
// HMAC-SHA256 under a pepper HKDF-derived from SESSION_SECRET with a
// dedicated info string (separate from the secret-encryption and store
// keys), tagged "hmac1:<kid>:<hex>" where kid fingerprints the pepper.
// A leaked store therefore cannot be brute-forced offline without the
// server secret. SESSION_SECRET_OLD is accepted for verification during
// rotation (its kid selects it); codes issued under an old pepper, and
// legacy codes (48-bit, bare unsalted SHA-256 hex from before this
// change), still verify once until regenerated and are flagged outdated
// so the UI can prompt regeneration. Comparison is timing-safe.
const RECOVERY_CODE_BYTES = 10; // 80 bits
function generateRecoveryCode() {
  const raw = base32Encode(crypto.randomBytes(RECOVERY_CODE_BYTES)); // 16 chars
  return raw.replace(/(.{4})(?=.)/g, "$1-");
}
function normalizeRecoveryCode(code) {
  return String(code || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
}
function recoveryPepper(sessionSecret) {
  return Buffer.from(crypto.hkdfSync(
    "sha256", String(sessionSecret), "sahbi-mfa-recovery-v1",
    "sahbi-mfa-recovery-pepper-v1", 32
  ));
}
function recoveryPepperKid(sessionSecret) {
  return crypto.createHash("sha256").update("sahbi-mfa-recovery-kid-v1\0")
    .update(recoveryPepper(sessionSecret)).digest("base64url").slice(0, 16);
}
function hashRecoveryCode(code, sessionSecret) {
  const mac = crypto.createHmac("sha256", recoveryPepper(sessionSecret))
    .update(normalizeRecoveryCode(code)).digest("hex");
  return `hmac1:${recoveryPepperKid(sessionSecret)}:${mac}`;
}
function isLegacyRecoveryHash(stored) {
  return /^[0-9a-f]{64}$/.test(String(stored || ""));
}
// True when any stored code is legacy-format or was peppered under a
// secret other than the current one: the user should regenerate.
function recoveryHashesOutdated(hashes, currentSecret) {
  const list = Array.isArray(hashes) ? hashes : [];
  if (!list.length) return false;
  if (!currentSecret) return true;
  const prefix = `hmac1:${recoveryPepperKid(currentSecret)}:`;
  return list.some((h) => !String(h).startsWith(prefix));
}
// secrets: [current, old?] session secrets. Legacy entries verify against
// the pre-change scheme (SHA-256 of the uppercased code as typed, keeping
// any -/_ characters those codes could contain).
function verifyRecoveryCodeHash(stored, code, secrets) {
  const entry = String(stored || "");
  if (isLegacyRecoveryHash(entry)) {
    const given = crypto.createHash("sha256").update(String(code || "").trim().toUpperCase()).digest();
    return crypto.timingSafeEqual(given, Buffer.from(entry, "hex"));
  }
  const parts = entry.split(":");
  if (parts.length !== 3 || parts[0] !== "hmac1" || !/^[0-9a-f]{64}$/.test(parts[2])) return false;
  const normalized = normalizeRecoveryCode(code);
  if (normalized.length !== 16) return false;
  for (const secret of secrets || []) {
    if (!secret || recoveryPepperKid(secret) !== parts[1]) continue;
    const mac = crypto.createHmac("sha256", recoveryPepper(secret)).update(normalized).digest();
    if (crypto.timingSafeEqual(mac, Buffer.from(parts[2], "hex"))) return true;
  }
  return false;
}

module.exports = { generateSecret, totpCode, verifyTotp, verifyTotpStep, otpauthUrl, base32Encode, base32Decode, RECOVERY_CODE_BYTES, generateRecoveryCode, normalizeRecoveryCode, recoveryPepper, recoveryPepperKid, hashRecoveryCode, isLegacyRecoveryHash, recoveryHashesOutdated, verifyRecoveryCodeHash };
