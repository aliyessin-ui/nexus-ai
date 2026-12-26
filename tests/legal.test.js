"use strict";
/* Legal pages: {{OPERATOR_NAME}}/{{SUPPORT_CONTACT}} substituted at
   serve time from env (escaped, with safe defaults), draft clauses
   present, HTML and legal/*-DRAFT.md in sync. No paid calls. */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { renderLegalPage, escapeHtml, DEFAULT_OPERATOR_NAME, DEFAULT_SUPPORT_CONTACT } = require("../lib/legal");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

// Unit: substitution, defaults, escaping, SUPPORT_EMAIL fallback.
const tpl = "Operator: {{OPERATOR_NAME}}. Contact: {{SUPPORT_CONTACT}} / {{SUPPORT_CONTACT}}.";
ok(renderLegalPage(tpl, () => "") ===
  `Operator: ${DEFAULT_OPERATOR_NAME}. Contact: ${DEFAULT_SUPPORT_CONTACT} / ${DEFAULT_SUPPORT_CONTACT}.`,
  "defaults substituted, no raw placeholders");
const evil = { OPERATOR_NAME: `<script>alert("x")</script>`, SUPPORT_CONTACT: `a@b.example & <b>bold</b>` };
const rendered = renderLegalPage(tpl, (n) => evil[n] || "");
ok(!rendered.includes("<script>") && rendered.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"),
  "operator name HTML-escaped (no injection)");
ok(rendered.includes("a@b.example &amp; &lt;b&gt;bold&lt;/b&gt;"), "support contact HTML-escaped");
ok(renderLegalPage(tpl, (n) => (n === "SUPPORT_EMAIL" ? "help@example.com" : "")).includes("help@example.com"),
  "SUPPORT_EMAIL fallback still works");
ok(escapeHtml(`&<>"'`) === "&amp;&lt;&gt;&quot;&#39;", "escapeHtml covers all five characters");

// Pages: clauses, DRAFT markers, effective date, MD/HTML sync.
const pages = [
  ["public/legal/terms.html", "legal/TERMS-DRAFT.md",
    ["at least 16 years old", "age of digital consent", "you own the output",
     "may not be unique", "intellectual-property clearance",
     "only as needed to operate", "indemnify the operator",
     "repeat infringers", "Material changes will be notified",
     "suspend or terminate", "export your data"]],
  ["public/legal/privacy.html", "legal/PRIVACY-DRAFT.md",
    ["Retention:", "within 30 days", "current day and month counts",
     "hashed identifier", "Rate-limit records are keyed by hashed IP",
     "no request/access log", "Sub-processors", "International transfers",
     "without undue delay", "private channel",
     "Never post personal data in public GitHub Issues",
     "BYOK API keys are used for the request only"]],
  ["public/legal/support.html", "legal/SUPPORT-DRAFT.md",
    ["Never send your password or API keys", "private channel",
     "Never post personal data"]],
];
for (const [htmlPath, mdPath, clauses] of pages) {
  const html = read(htmlPath), md = read(mdPath);
  ok(html.includes("DRAFT") && md.includes("DRAFT"), `${htmlPath}: DRAFT marker kept`);
  ok(html.includes("Effective date: 26 December 2026.") && md.includes("Effective date: 26 December 2026."),
    `${htmlPath}: effective date present`);
  for (const c of clauses) ok(html.includes(c) && md.includes(c), `${htmlPath}: clause "${c.slice(0, 48)}" in HTML + MD`);
  // Sync: every MD paragraph appears verbatim in the HTML page.
  const paras = md.split(/\n\n+/).slice(1).map((p) => p.trim()).filter(Boolean);
  ok(paras.every((p) => html.includes(p)), `${mdPath}: all paragraphs in sync with HTML`);
}
ok(read("public/legal/terms.html").includes("must publish their legal identity"),
  "operator-must-publish-identity line kept");
ok(read("NOTICE.md").includes("does not grant any rights") && read("NOTICE.md").includes("fennec logo"),
  "NOTICE.md: MIT covers code, not name/logo");
ok(read("README.md").includes("NOTICE.md") && read("README.md").includes("OPERATOR_NAME") &&
   read("README.md").includes("SUPPORT_CONTACT"), "README documents NOTICE + legal env vars");
ok(read(".env.example").includes("OPERATOR_NAME=") && read(".env.example").includes("SUPPORT_CONTACT="),
  ".env.example documents legal env vars");

async function waitHealth(port) {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start");
}
async function serveAndFetch(port, extraEnv) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-legal-"));
  const child = spawn(process.execPath, ["server.js"], {
    cwd: root,
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port),
      DATA_FILE: path.join(tmp, "data.json"),
      SESSION_SECRET: "legal-test-session-secret-0123456789abcdef", ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await waitHealth(port);
    const out = {};
    for (const p of ["terms", "privacy", "support"]) {
      const r = await fetch(`http://127.0.0.1:${port}/legal/${p}.html`);
      out[p] = { status: r.status, text: await r.text() };
    }
    return out;
  } finally {
    child.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
async function main() {
  const custom = await serveAndFetch(3431, {
    OPERATOR_NAME: `Example <Ops> & "Co"`, SUPPORT_CONTACT: "support@example.com",
  });
  for (const [p, r] of Object.entries(custom)) {
    ok(r.status === 200 && !r.text.includes("{{OPERATOR_NAME}}") && !r.text.includes("{{SUPPORT_CONTACT}}"),
      `served /legal/${p}.html: no raw placeholders`);
  }
  ok(custom.terms.text.includes("Example &lt;Ops&gt; &amp; &quot;Co&quot;") &&
     !custom.terms.text.includes("<Ops>"), "served terms: env operator name escaped");
  ok(custom.support.text.includes("support@example.com"), "served support: env contact substituted");
  const defaults = await serveAndFetch(3432, {});
  ok(defaults.privacy.text.includes(DEFAULT_OPERATOR_NAME) &&
     defaults.privacy.text.includes(DEFAULT_SUPPORT_CONTACT),
     "served privacy with no env: safe defaults, no placeholders");
  console.log(`\n${passed} assertions passed`);
}
main().catch((err) => { console.error(err); process.exit(1); });
