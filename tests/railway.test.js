"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
async function waitHealth(port) {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start");
}
class Client {
  constructor(port) { this.base = `http://127.0.0.1:${port}`; this.cookies = {}; this.csrf = ""; }
  async req(p, { method = "GET", body, headers = {}, raw } = {}) {
    const h = { ...headers };
    if (Object.keys(this.cookies).length) h.Cookie = Object.entries(this.cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; ");
    if (this.csrf && !h["X-CSRF-Token"]) h["X-CSRF-Token"] = this.csrf;
    let payload = raw;
    if (body !== undefined) { h["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
    const res = await fetch(this.base + p, { method, headers: h, body: payload });
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    this.lastSetCookie = set;
    for (const line of set) {
      const [pair] = line.split(";"); const i = pair.indexOf("=");
      const k = pair.slice(0, i), v = decodeURIComponent(pair.slice(i + 1));
      if (v) this.cookies[k] = v; else delete this.cookies[k];
    }
    const text = await res.text(); let json = null;
    try { json = JSON.parse(text); } catch {}
    if (json && json.csrfToken) this.csrf = json.csrfToken;
    return { status: res.status, json, text };
  }
}
async function main() {
  const root = path.join(__dirname, "..");
  const railway = JSON.parse(fs.readFileSync(path.join(root, "railway.json"), "utf8"));
  ok(railway.build.builder === "DOCKERFILE" && railway.deploy.healthcheckPath === "/api/health" && !("startCommand" in railway.deploy), "railway.json Dockerfile + healthcheck");
  const serverSrc = fs.readFileSync(path.join(root, "server.js"), "utf8");
  ok(serverSrc.includes('server.listen(PORT, "0.0.0.0"'), "binds 0.0.0.0:$PORT");
  ok(serverSrc.includes("RAILWAY_VOLUME_MOUNT_PATH"), "DATA_FILE can use Railway Volume mount");
  for (const f of ["RAILWAY-SETUP.md", "legal/PRIVACY-DRAFT.md", "legal/TERMS-DRAFT.md", "legal/SUPPORT-DRAFT.md", "ROADMAP.md", "LICENSE"]) {
    ok(fs.existsSync(path.join(root, f)), `exists ${f}`);
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-railway-"));
  const port = 3421;
  const child = spawn(process.execPath, ["server.js"], {
    cwd: root,
    env: {
      PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: path.join(tmp, "data.json"),
      SESSION_SECRET: "test-session-secret-at-least-32-chars", NODE_ENV: "production", COOKIE_SECURE: "true", TRUST_PROXY: "true",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await waitHealth(port);
    const user = new Client(port);
    let r = await user.req("/api/me", { headers: { "X-Forwarded-For": "203.0.113.9" } });
    ok(r.status === 200 && user.lastSetCookie.some((x) => x.includes("Secure")), "secure cookies in production behind proxy");
    r = await user.req("/legal/privacy.html");
    ok(r.status === 200 && r.text.includes("DRAFT"), "legal privacy draft page served");
    r = await user.req("/");
    ok(r.text.includes("/legal/terms.html") && !r.text.includes("/legal/refund.html"), "footer legal links present");
    await user.req("/api/auth/register", { method: "POST", body: { email: "railway@example.com", password: "correct-horse-789" } });
    r = await user.req("/api/me");
    const userId = r.json.user.id;
    ok(Boolean(userId), "registered user id");
    r = await user.req("/api/health");
    ok(r.json.store.writable === true && r.json.store.fallback === false, "store writable, no fallback");
    console.log(`\n${passed} assertions passed`);
  } finally {
    child.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch((err) => { console.error(err); process.exit(1); });
