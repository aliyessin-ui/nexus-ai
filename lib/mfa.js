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
module.exports = { generateSecret, totpCode, verifyTotp, verifyTotpStep, otpauthUrl, base32Encode, base32Decode };
