"use strict";
// Regression (#11): account-email links must never derive from the request
// Host header. With PUBLIC_BASE_URL unset/invalid, no token is minted and
// no mail is sent (generic API responses, no lockout); with a valid
// PUBLIC_BASE_URL, links use that origin even under a forged Host.
const http = require("node:http"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn } = require("node:child_process");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }

function request(port, method, urlPath, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({ host: "127.0.0.1", port, method, path: urlPath,
      headers: { Host: "evil.example", ...(data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}), ...headers } },
      (res) => { let b = ""; res.on("data", (c) => b += c); res.on("end", () => {
        let json = {}; try { json = JSON.parse(b); } catch {}
        resolve({ status: res.statusCode, json, headers: res.headers });
      }); });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

async function scenario(label, port, extraEnv, mail, expectSent) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-email-links-"));
  const dataFile = path.join(tmp, "data.json");
  const before = mail.length;
  const child = spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: dataFile,
      SESSION_SECRET: "test-session-secret-0123456789abcdef",
      RESEND_API_KEY: "test-resend-key", EMAIL_FROM: "Sahbi AI <noreply@example.test>",
      RESEND_BASE_URL: mail.base, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = ""; child.stderr.on("data", (c) => stderr += c);
  try {
    for (let i = 0; i < 50; i++) {
      try { const r = await request(port, "GET", "/api/health"); if (r.status === 200) break; } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    const me = await request(port, "GET", "/api/me");
    const cookie = (me.headers["set-cookie"] || []).map((c) => c.split(";")[0]).join("; ");
    const headers = { "X-CSRF-Token": me.json.csrfToken, Cookie: cookie };
    const email = `user-${port}@example.test`;
    const reg = await request(port, "POST", "/api/auth/register", { headers, body: { email, password: "correct-horse-123" } });
    ok(reg.status === 201, `${label}: register succeeds (generic, no lockout)`);
    const reset = await request(port, "POST", "/api/auth/password-reset-request", { headers, body: { email } });
    ok(reset.status === 200 && /If that email has an account/.test(reset.json.message || ""), `${label}: reset request generic response`);
    const sent = mail.slice(before);
    const stored = fs.existsSync(dataFile) ? fs.readFileSync(dataFile, "utf8") : "";
    if (!expectSent) {
      ok(sent.length === 0, `${label}: no mail sent under forged Host`);
      ok(!stored.includes("passwordReset") && !stored.includes("emailVerify"), `${label}: no verify/reset token minted`);
      ok(!stored.includes("evil.example"), `${label}: forged Host nowhere in store`);
    } else {
      ok(sent.length === 2, `${label}: verify + reset mail sent`);
      ok(sent.every((m) => !m.text.includes("evil.example")), `${label}: forged Host not in mail links`);
      ok(sent[0].text.includes("https://sahbi.example.test/?verify="), `${label}: verify link uses PUBLIC_BASE_URL`);
      ok(sent[1].text.includes("https://sahbi.example.test/?reset="), `${label}: reset link uses PUBLIC_BASE_URL`);
    }
  } finally { child.kill(); }
}

async function main() {
  const mail = [];
  const mock = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => b += c);
    req.on("end", () => { try { mail.push(JSON.parse(b)); } catch {}
      res.writeHead(200, { "Content-Type": "application/json" }); res.end("{}"); });
  });
  await new Promise((r) => mock.listen(0, "127.0.0.1", r));
  mail.base = `http://127.0.0.1:${mock.address().port}`;
  try {
    await scenario("unset PUBLIC_BASE_URL", 3431, {}, mail, false);
    await scenario("invalid PUBLIC_BASE_URL", 3432, { PUBLIC_BASE_URL: "https://user:pass@sahbi.example.test/some/path?x=1" }, mail, false);
    await scenario("http non-loopback PUBLIC_BASE_URL", 3433, { PUBLIC_BASE_URL: "http://sahbi.example.test" }, mail, false);
    await scenario("valid PUBLIC_BASE_URL", 3434, { PUBLIC_BASE_URL: "https://sahbi.example.test/" }, mail, true);
  } finally { mock.close(); }
  console.log(`\n${passed} assertions passed`);
}
main().catch((e) => { console.error(e); process.exit(1); });
