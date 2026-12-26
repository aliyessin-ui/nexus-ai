"use strict";
// Browser smoke test: boots the real server and fetches what a phone
// browser fetches first (HTML, JS modules, CSS, fennec, connectors).
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn } = require("node:child_process");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-smoke-"));
  const port = 3431;
  const child = spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: path.join(tmp, "data.json"), SESSION_SECRET: "test-session-secret" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 50; i++) { try { const r = await fetch(base + "/api/health"); if (r.ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
    let res = await fetch(base + "/");
    ok(res.status === 200 && (res.headers.get("content-security-policy") || "").includes("default-src 'self'"), "homepage 200 + CSP");
    const html = await res.text();
    ok(html.includes('id="account-controls"') && html.includes('id="engineering-skill"') && html.includes("/tools.js"), "homepage has account controls, skills picker, tools module");
    ok(!html.includes("data:image/webp"), "fennec not inlined in HTML");
    for (const asset of ["/app.js", "/tools.js", "/styles.css", "/theme-init.js"]) {
      res = await fetch(base + asset);
      ok(res.status === 200 && (await res.text()).length > 100, `${asset} served`);
    }
    res = await fetch(base + "/fennec.webp");
    ok(res.status === 200 && res.headers.get("content-type") === "image/webp" && (await res.arrayBuffer()).byteLength > 10000, "fennec.webp served as image");
    res = await fetch(base + "/api/connectors");
    const conn = await res.json();
    const entry = conn.connectors.find((c) => c.id === "engineering-skills");
    ok(entry && entry.skills.length === 27 && Boolean(conn.costPolicy), "connectors: 27 skills + cost policy");
    console.log(`\n${passed} assertions passed`);
  } finally { child.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
}
main().catch((err) => { console.error(err); process.exit(1); });
