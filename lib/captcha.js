"use strict";
// Cloudflare Turnstile CAPTCHA — zero-dependency, env-gated.
// Honestly disabled until TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are
// both set by the operator (same pattern as Resend email / Google OAuth):
// registration, login and email-link requests then work exactly as before.
// When configured, the browser widget (public/captcha.js) produces a
// single-use token and server.js verifies it here before creating an
// account or sending a verification/reset email. The secret key is only
// ever sent to Cloudflare's siteverify endpoint; it is never returned to
// the browser, logged, or included in any response. Only the public site
// key is exposed (GET /api/captcha).
const DEFAULT_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function captchaConfigured(env) {
  return Boolean(env("TURNSTILE_SITE_KEY") && env("TURNSTILE_SECRET_KEY"));
}

function captchaSiteKey(env) {
  return captchaConfigured(env) ? env("TURNSTILE_SITE_KEY") : "";
}

// Endpoint comes from the server environment only. The override exists for
// tests / proxies; server.js validates it and uses DNS-pinned fetch for
// the real Cloudflare host.
function captchaVerifyEndpoint(env) {
  const override = env("TURNSTILE_VERIFY_URL");
  return { url: override || DEFAULT_VERIFY_URL, overridden: Boolean(override) };
}

// doFetch(url, { method, headers, body }) -> { status, json }
// Returns { ok: true } when not configured (feature off) or Cloudflare
// accepts the token; { ok: false, reason } otherwise. Fails closed when
// configured: missing token, rejection, or an unreachable verifier all
// block the protected action rather than silently letting bots through.
async function verifyCaptcha(env, token, remoteIp, doFetch) {
  if (!captchaConfigured(env)) return { ok: true, skipped: true };
  const cleanToken = typeof token === "string" ? token.trim() : "";
  if (!cleanToken || cleanToken.length > 4096) return { ok: false, reason: "missing_token" };
  const { url } = captchaVerifyEndpoint(env);
  const form = new URLSearchParams({ secret: env("TURNSTILE_SECRET_KEY"), response: cleanToken });
  if (remoteIp && remoteIp !== "unknown") form.set("remoteip", remoteIp);
  let res;
  try {
    res = await doFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
  } catch {
    return { ok: false, reason: "verifier_unreachable" };
  }
  if (!res || res.status !== 200 || !res.json || res.json.success !== true) {
    const codes = res && res.json && Array.isArray(res.json["error-codes"]) ? res.json["error-codes"] : [];
    return { ok: false, reason: codes[0] || "rejected" };
  }
  return { ok: true };
}

module.exports = { captchaConfigured, captchaSiteKey, captchaVerifyEndpoint, verifyCaptcha };
