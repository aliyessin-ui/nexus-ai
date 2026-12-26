"use strict";
// Session-secret policy shared by store encryption, per-secret
// encryption, MFA recovery peppering and demo identity signing.
//
// Production means NODE_ENV=production OR an https PUBLIC_BASE_URL:
// a public https deployment that forgot NODE_ENV must not silently run
// with a plaintext store or a forgeable demo identity. In production a
// SESSION_SECRET of at least 32 characters is required and startup
// refuses without one (enforced by resolveStoreCrypto and, as defence
// in depth, resolveDemoSecret below).
//
// There is deliberately NO hard-coded fallback secret anywhere. In
// development without SESSION_SECRET, demo signing uses an ephemeral
// per-process random secret with a loud warning: demo cookies/quota
// identity reset on restart, but nothing is ever signed with a known
// string. The ephemeral secret is never used for store or per-secret
// encryption (those stay plaintext-with-warning / unavailable in dev,
// exactly as before), so a restart cannot lock the operator out.
const crypto = require("node:crypto");

const MIN_SESSION_SECRET_LENGTH = 32;

function isProductionEnv({ nodeEnv, publicBaseUrl } = {}) {
  if (String(nodeEnv || "").trim() === "production") return true;
  const base = String(publicBaseUrl || "").trim();
  if (!base) return false;
  try {
    return new URL(base).protocol === "https:";
  } catch {
    // Fail closed: anything that claims to be https counts, even if
    // the rest of the URL is malformed.
    return /^https:\/\//i.test(base);
  }
}

// Resolve the secret used ONLY for demo cookie HMAC + demo quota
// fingerprinting. Returns { secret, ephemeral, warning }.
// - Configured secret: used as-is in dev; in production it must meet
//   the length floor or this throws (startup refusal).
// - No secret in production: throws (startup refusal).
// - No secret in development: ephemeral random secret + loud warning.
function resolveDemoSecret({ secret, production } = {}) {
  const configured = typeof secret === "string" ? secret.trim() : "";
  if (configured) {
    if (production && configured.length < MIN_SESSION_SECRET_LENGTH) {
      const err = new Error(
        "SESSION_SECRET (at least 32 characters) is required in production " +
        "(NODE_ENV=production or an https PUBLIC_BASE_URL): it signs demo " +
        "identity/quota cookies and encrypts the account store. Set " +
        "SESSION_SECRET and restart. Refusing to run with a short secret."
      );
      err.code = "SESSION_SECRET_REQUIRED";
      throw err;
    }
    return { secret: configured, ephemeral: false, warning: null };
  }
  if (production) {
    const err = new Error(
      "SESSION_SECRET (at least 32 characters) is required in production " +
      "(NODE_ENV=production or an https PUBLIC_BASE_URL): it signs demo " +
      "identity/quota cookies and encrypts the account store. Set " +
      "SESSION_SECRET and restart. Refusing to fall back to a known secret."
    );
    err.code = "SESSION_SECRET_REQUIRED";
    throw err;
  }
  return {
    secret: crypto.randomBytes(32).toString("base64url"),
    ephemeral: true,
    warning: "WARNING: SESSION_SECRET is not set, so demo identity/quota cookies are signed with an EPHEMERAL per-process secret (development only; demo identity resets on restart). Set SESSION_SECRET (at least 32 characters) for any real deployment; production (NODE_ENV=production or an https PUBLIC_BASE_URL) requires it and refuses to start without it.",
  };
}

module.exports = { MIN_SESSION_SECRET_LENGTH, isProductionEnv, resolveDemoSecret };
