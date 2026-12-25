"use strict";
/* Cloudflare Turnstile CAPTCHA: pure helpers + full gate against a local
   mock siteverify (register / reset-request / resend required, login
   after 3 failures, secret never exposed, disabled mode unchanged).
   No real Cloudflare account, no live calls. */
const assert = require("node:assert");
const http = require("node:http"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn } = require("node:child_process");
const C = require("../lib/captcha");
let passed = 0;
function ok(name, cond) { assert.ok(cond, name); passed++; console.log(`ok ${passed} - ${name}`); }
function listen(s) { return new Promise((r) => s.listen(0, "127.0.0.1", () => r(s.address().port))); }

(async () => {
  // Pure helpers
  const envOf = (obj) => (n) => obj[n] || "";
  ok("configured gate needs both keys",
    !C.captchaConfigured(envOf({})) &&
    !C.captchaConfigured(envOf({ TURNSTILE_SITE_KEY: "site" })) &&
    !C.captchaConfigured(envOf({ TURNSTILE_SECRET_KEY: "secret" })) &&
    C.captchaConfigured(envOf({ TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" })));
  ok("site key only exposed when configured",
    C.captchaSiteKey(envOf({ TURNSTILE_SITE_KEY: "site" })) === "" &&
    C.captchaSiteKey(envOf({ TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" })) === "site");
  ok("default verify endpoint is Cloudflare",
    C.captchaVerifyEndpoint(envOf({})).url === "https://challenges.cloudflare.com/turnstile/v0/siteverify" &&
    C.captchaVerifyEndpoint(envOf({})).overridden === false);
  const both = envOf({ TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" });
  ok("unconfigured verify is skipped", (await C.verifyCaptcha(envOf({}), "", "", async () => { throw new Error("must not call"); })).skipped === true);
  ok("missing token rejected without calling verifier",
    (await C.verifyCaptcha(both, "  ", "", async () => { throw new Error("must not call"); })).ok === false);
  ok("rejected token surfaces error code",
    (await C.verifyCaptcha(both, "bad", "", async () => ({ status: 200, json: { success: false, "error-codes": ["invalid-input-response"] } }))).reason === "invalid-input-response");
  ok("unreachable verifier fails closed",
    (await C.verifyCaptcha(both, "tok", "", async () => { throw new Error("down"); })).ok === false);

  // Mock siteverify: only "good-token" passes; records the secret it saw.
  const seen = [];
  const mock = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c));
    req.on("end", () => {
      const form = new URLSearchParams(b);
      seen.push({ url: req.url, secret: form.get("secret"), response: form.get("response") });
      const good = form.get("response") === "good-token";
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(good ? { success: true } : { success: false, "error-codes": ["invalid-input-response"] }));
    });
  });
  const mockPort = await listen(mock);

  async function boot(port, extraEnv) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-captcha-"));
    const child = spawn(process.execPath, ["server.js"], {
      cwd: path.join(__dirname, ".."),
      env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: path.join(tmp, "data.json"), SESSION_SECRET: "test-session-secret-0123456789abcdef", PUBLIC_BASE_URL: `http://127.0.0.1:${port}`, ...extraEnv },
      stdio: ["ignore", "pipe", "pipe"],
    });
    for (let i = 0; i < 50; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) break; } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    return { child, tmp };
  }
  function client(port) {
    const cookies = {}; let csrf = "";
    async function req(p, body) {
      const h = {};
      if (body !== undefined) h["Content-Type"] = "application/json";
      if (Object.keys(cookies).length) h.Cookie = Object.entries(cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; ");
      if (csrf && body !== undefined) h["X-CSRF-Token"] = csrf;
      const res = await fetch(`http://127.0.0.1:${port}${p}`, {
        method: body === undefined ? "GET" : "POST", headers: h,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: "manual",
      });
      for (const line of (res.headers.getSetCookie ? res.headers.getSetCookie() : [])) {
        const [pair] = line.split(";"); const i = pair.indexOf("=");
        const val = decodeURIComponent(pair.slice(i + 1));
        if (val) cookies[pair.slice(0, i)] = val; else delete cookies[pair.slice(0, i)];
      }
      const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
      if (json && json.csrfToken) csrf = json.csrfToken;
      return { status: res.status, json, text, headers: res.headers };
    }
    return { req };
  }

  const SECRET = "test-turnstile-secret-value";
  const port = 3487;
  const { child, tmp } = await boot(port, {
    TURNSTILE_SITE_KEY: "test-site-key",
    TURNSTILE_SECRET_KEY: SECRET,
    TURNSTILE_VERIFY_URL: `http://127.0.0.1:${mockPort}/siteverify`,
  });
  try {
    const c = client(port);
    let r = await c.req("/api/health");
    ok("health reports captchaConfigured true", r.status === 200 && r.json.captchaConfigured === true && !r.text.includes(SECRET));
    r = await c.req("/api/captcha");
    ok("captcha config exposes site key only", r.status === 200 && r.json.configured === true && r.json.siteKey === "test-site-key" && !r.text.includes(SECRET));
    r = await c.req("/");
    ok("homepage has widget mount + script, no secret",
      r.status === 200 && r.text.includes('id="auth-captcha"') && r.text.includes("/captcha.js") && !r.text.includes(SECRET));
    const csp = r.headers.get("content-security-policy") || "";
    ok("CSP allows Turnstile origins when configured",
      csp.includes("script-src 'self' https://challenges.cloudflare.com") &&
      csp.includes("frame-src 'self' https://challenges.cloudflare.com") &&
      csp.includes("connect-src 'self' https://challenges.cloudflare.com"));

    await c.req("/api/me");
    r = await c.req("/api/auth/register", { email: "cap@example.com", password: "correct-horse-123" });
    ok("register without token rejected", r.status === 400 && r.json.code === "captcha_failed" && !r.text.includes(SECRET));
    r = await c.req("/api/auth/register", { email: "cap@example.com", password: "correct-horse-123", captchaToken: "bad-token" });
    ok("register with invalid token rejected", r.status === 400 && r.json.code === "captcha_failed");
    r = await c.req("/api/auth/register", { email: "cap@example.com", password: "correct-horse-123", captchaToken: "good-token" });
    ok("register with valid token succeeds", r.status === 201);
    ok("secret sent only to siteverify", seen.length >= 2 && seen.every((s) => s.secret === SECRET && s.url === "/siteverify"));

    r = await c.req("/api/auth/password-reset-request", { email: "cap@example.com" });
    ok("reset-request without token rejected", r.status === 400 && r.json.code === "captcha_failed");
    r = await c.req("/api/auth/password-reset-request", { email: "cap@example.com", captchaToken: "good-token" });
    ok("reset-request with valid token generic ok", r.status === 200 && r.json.ok === true);
    r = await c.req("/api/auth/resend-verification", { email: "cap@example.com", captchaToken: "bad-token" });
    ok("resend with invalid token rejected", r.status === 400 && r.json.code === "captcha_failed");
    r = await c.req("/api/auth/resend-verification", { email: "cap@example.com", captchaToken: "good-token" });
    ok("resend with valid token generic ok", r.status === 200 && r.json.ok === true);

    // Login: CAPTCHA only after 3 failed attempts.
    const c2 = client(port);
    await c2.req("/api/me");
    for (let i = 1; i <= 3; i++) {
      r = await c2.req("/api/auth/login", { email: "cap@example.com", password: "wrong-password-123" });
      ok(`failed login ${i} needs no captcha yet`, r.status === 401);
    }
    r = await c2.req("/api/auth/login", { email: "cap@example.com", password: "correct-horse-123" });
    ok("login after 3 failures requires captcha", r.status === 400 && r.json.code === "captcha_failed");
    r = await c2.req("/api/auth/login", { email: "cap@example.com", password: "correct-horse-123", captchaToken: "good-token" });
    ok("login with captcha succeeds", r.status === 200);
  } finally {
    child.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  // Disabled mode: no keys -> everything works as before, nothing exposed.
  const port2 = 3488;
  const off = await boot(port2, {});
  try {
    const c = client(port2);
    let r = await c.req("/api/health");
    ok("health reports captchaConfigured false", r.status === 200 && r.json.captchaConfigured === false);
    r = await c.req("/api/captcha");
    ok("captcha config off, no site key", r.status === 200 && r.json.configured === false && r.json.siteKey === "");
    r = await c.req("/");
    const csp = r.headers.get("content-security-policy") || "";
    ok("CSP has no Turnstile origin when off", !csp.includes("challenges.cloudflare.com"));
    await c.req("/api/me");
    r = await c.req("/api/auth/register", { email: "nocap@example.com", password: "correct-horse-123" });
    ok("register without token works when off", r.status === 201);
    r = await c.req("/api/auth/password-reset-request", { email: "nocap@example.com" });
    ok("reset-request works when off", r.status === 200 && r.json.ok === true);
  } finally {
    off.child.kill();
    fs.rmSync(off.tmp, { recursive: true, force: true });
    mock.close();
  }

  console.log(`captcha.test.js: ${passed} assertions passed`);
})().catch((err) => { console.error(err); process.exit(1); });
