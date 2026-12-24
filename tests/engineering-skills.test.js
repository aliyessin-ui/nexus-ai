"use strict";
const http = require("node:http"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn } = require("node:child_process");
const { MATT_POCOCK_SKILLS } = require("../skills/matt-pocock-skills");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
function listen(server) { return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server.address().port))); }
async function waitHealth(port) { for (let i = 0; i < 50; i++) { try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) return; } catch {} await new Promise((r) => setTimeout(r, 100)); } throw new Error("server did not start"); }

async function main() {
  ok(MATT_POCOCK_SKILLS.length === 27, "27 promoted skills bundled");
  ok(new Set(MATT_POCOCK_SKILLS.map((s) => s.name)).size === 27, "skill names are unique");
  ok(MATT_POCOCK_SKILLS.filter((s) => s.category === "engineering").length === 20, "20 engineering skills");
  ok(MATT_POCOCK_SKILLS.filter((s) => s.category === "productivity").length === 7, "7 productivity skills");
  ok(MATT_POCOCK_SKILLS.every((s) => s.command === "/" + s.name && s.description && s.instructions.length > 30), "every skill has command, description and instructions");
  ok(fs.readFileSync(path.join(__dirname, "..", "skills", "LICENSE-MATT-POCOCK.txt"), "utf8").includes("Copyright (c) 2026 Matt Pocock"), "Matt Pocock MIT licence bundled");
  ok(fs.readFileSync(path.join(__dirname, "..", "Dockerfile"), "utf8").includes("COPY skills ./skills"), "Docker image copies skills folder");

  const seen = [];
  const mock = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => body += c);
    req.on("end", () => {
      seen.push(body);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ model: "mock-model", choices: [{ message: { content: "Mock AI answer" } }] }));
    });
  });
  const mockPort = await listen(mock);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-skills-"));
  const port = 3421;
  const child = spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: path.join(tmp, "data.json"), SESSION_SECRET: "test-session-secret", DEMO_OPERATOR_FUNDED: "true", DEMO_DAILY_LIMIT: "20", AI_API_KEY: "dummy-operator", AI_BASE_URL: `http://127.0.0.1:${mockPort}/v1`, AI_MODEL: "mock-model" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await waitHealth(port);
    const base = `http://127.0.0.1:${port}`;
    let res = await fetch(base + "/");
    let text = await res.text();
    ok(text.includes('id="engineering-skill"') && text.includes('id="engineering-skill-use"'), "Engineering Skills picker in Tools");
    ok(text.includes("Loading skills"), "picker placeholder before catalog loads");
    ok(text.includes("mattpocock/skills by Matt Pocock (MIT)"), "picker credits Matt Pocock MIT source");

    res = await fetch(base + "/api/connectors");
    let json = await res.json();
    const connector = json.connectors.find((c) => c.id === "engineering-skills");
    ok(Boolean(connector) && connector.configured === true && /\/tdd/.test(connector.hint) && connector.skills.length === 27, "Engineering Skills connector status + single-source catalog");

    res = await fetch(base + "/api/me");
    json = await res.json();
    const csrf = json.csrfToken;
    const cookie = (res.headers.getSetCookie ? res.headers.getSetCookie() : []).map((x) => x.split(";")[0]).join("; ");
    async function chat(prompt) {
      const r = await fetch(base + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Cookie: cookie },
        body: JSON.stringify({ agent: "coding", prompt }),
      });
      return { status: r.status, json: await r.json() };
    }

    let r = await chat("/tdd Build a slugify function");
    ok(r.status === 200 && r.json.skillUsed === "/tdd", "/tdd selects the TDD skill");
    ok(seen.at(-1).includes("ENGINEERING SKILL SELECTED: /tdd") && seen.at(-1).includes("BEGIN SKILL INSTRUCTIONS"), "selected skill instructions sent upstream");
    ok(seen.at(-1).includes("NEXUS LIMITS OVERRIDE") && seen.at(-1).includes("Never claim that you ran tests"), "Nexus no-local-repo limits sent with skill");

    r = await chat("Write a slugify function");
    ok(r.status === 200 && r.json.skillUsed === null, "ordinary Coding prompt uses no skill");
    ok(!seen.at(-1).includes("BEGIN SKILL INSTRUCTIONS"), "ordinary prompt does not pay skill token cost");

    r = await chat("/ask-matt I need to fix a failing payment flow");
    ok(r.status === 200 && r.json.skillUsed === "/ask-matt" && seen.at(-1).includes("/writing-for-agents"), "/ask-matt receives the full skill catalog");

    r = await chat("/grill-with-docs Sharpen my app idea");
    ok(r.status === 200 && r.json.skillUsed === "/grill-with-docs" && seen.at(-1).includes("Delegated skill: /grilling") && seen.at(-1).includes("Delegated skill: /domain-modeling"), "delegated grilling/domain-modeling instructions included");

    r = await chat("/not-a-real-skill hello");
    ok(r.status === 200 && r.json.skillUsed === null && !seen.at(-1).includes("BEGIN SKILL INSTRUCTIONS"), "unknown slash command does not inject a skill");

    console.log(`\n${passed} assertions passed`);
  } finally {
    child.kill();
    mock.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch((err) => { console.error(err); process.exit(1); });
