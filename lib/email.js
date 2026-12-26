"use strict";
// Transactional email via Resend (https://resend.com) — zero-dependency.
// Configured only when RESEND_API_KEY and EMAIL_FROM are set; otherwise
// email features stay honestly disabled and accounts work as before.
function emailConfigured(env) {
  return Boolean(env("RESEND_API_KEY") && env("EMAIL_FROM"));
}
// Partial config (exactly one of the pair set) is a misconfiguration the
// operator almost certainly did not intend: report it instead of
// silently behaving as "email disabled".
function emailConfigStatus(env) {
  const missing = [];
  if (!env("RESEND_API_KEY")) missing.push("RESEND_API_KEY");
  if (!env("EMAIL_FROM")) missing.push("EMAIL_FROM");
  return {
    configured: missing.length === 0,
    misconfigured: missing.length === 1,
    missing,
  };
}
async function sendEmail(env, { to, subject, text }) {
  if (!emailConfigured(env)) return { sent: false, reason: "not_configured" };
  const base = (env("RESEND_BASE_URL") || "https://api.resend.com").replace(/\/+$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${base}/emails`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env("RESEND_API_KEY")}` },
      body: JSON.stringify({ from: env("EMAIL_FROM"), to: [to], subject, text }),
      signal: controller.signal,
    });
    if (!res.ok) return { sent: false, reason: `provider_http_${res.status}` };
    return { sent: true };
  } catch {
    return { sent: false, reason: "provider_unreachable" };
  } finally { clearTimeout(timer); }
}
module.exports = { emailConfigured, emailConfigStatus, sendEmail };
