"use strict";
// Regression (#8): OCR must spend the user's BYOK key, not the operator's,
// and anonymous demo OCR without BYOK must hit the demo gate.
const http = require("node:http"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn } = require("node:child_process");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
async function main() {
  const seen = [];
  const mock = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => b += c);
    req.on("end", () => {
      seen.push({ url: req.url, auth: req.headers.authorization || "" });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ model: "mock-vision", choices: [{ message: { content: "transcribed text" } }] }));
    });
  });
  await new Promise((r) => mock.listen(0, "127.0.0.1", r));
  const mockBase = `http://127.0.0.1:${mock.address().port}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-ocr-"));
  const port = 3421;
  const child = spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: path.join(tmp, "data.json"), SESSION_SECRET: "test-session-secret", DEMO_OPERATOR_FUNDED: "false", POE_API_KEY: "dummy-operator-key", POE_BASE_URL: mockBase + "/v1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    for (let i = 0; i < 50; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
    const me = await fetch(`http://127.0.0.1:${port}/api/me`);
    const meJson = await me.json();
    const cookie = (me.headers.getSetCookie ? me.headers.getSetCookie() : []).map((c) => c.split(";")[0]).join("; ");
    const headers = { "Content-Type": "application/json", "X-CSRF-Token": meJson.csrfToken, Cookie: cookie };
    const image = "data:image/png;base64,iVBORw0KGgo=";
    // Anonymous, no BYOK: demo gate must reject, operator key untouched.
    let r = await fetch(`http://127.0.0.1:${port}/api/ocr`, { method: "POST", headers, body: JSON.stringify({ provider: "poe", imageDataUrl: image }) });
    let j = await r.json();
    ok(r.status === 402 && j.code === "demo_setup_required", "anonymous OCR without BYOK hits demo gate");
    ok(seen.length === 0, "operator key not spent for anonymous OCR");
    // With BYOK: upstream must see the user's key.
    r = await fetch(`http://127.0.0.1:${port}/api/ocr`, { method: "POST", headers, body: JSON.stringify({ provider: "poe", byok: { apiKey: "user-byok-key-123" }, imageDataUrl: image }) });
    j = await r.json();
    ok(r.status === 200 && j.text === "transcribed text", "OCR with BYOK succeeds");
    ok(seen.length === 1 && seen[0].auth === "Bearer user-byok-key-123", "upstream Authorization is the user BYOK key");
    // Client payload shape regression.
    const filesSrc = fs.readFileSync(path.join(__dirname, "..", "public", "files.js"), "utf8");
    ok(filesSrc.includes("byok:") && !/provider: [^,]+, apiKey:/.test(filesSrc), "OCR client sends byok object, not flat apiKey");
  } finally {
    child.kill(); mock.close();
  }
  console.log(`\n${passed} assertions passed`);
}
main().catch((e) => { console.error(e); process.exit(1); });
