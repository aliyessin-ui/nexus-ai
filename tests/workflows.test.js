"use strict";
/* Automation workflow tests. Local mock provider only, no real keys. */
const http = require("node:http"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn } = require("node:child_process");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
function listen(server) { return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server.address().port))); }
async function waitHealth(port) {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start");
}
class Client {
  constructor(port) { this.base = `http://127.0.0.1:${port}`; this.cookies = {}; this.csrf = ""; }
  async req(p, { method = "GET", body } = {}) {
    const h = {};
    if (Object.keys(this.cookies).length) h.Cookie = Object.entries(this.cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; ");
    if (method !== "GET" && this.csrf) h["X-CSRF-Token"] = this.csrf;
    let payload;
    if (body !== undefined) { h["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
    const res = await fetch(this.base + p, { method, headers: h, body: payload });
    for (const line of (res.headers.getSetCookie ? res.headers.getSetCookie() : [])) {
      const [pair] = line.split(";"); const i = pair.indexOf("=");
      const k = pair.slice(0, i), v = decodeURIComponent(pair.slice(i + 1));
      if (v) this.cookies[k] = v; else delete this.cookies[k];
    }
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    if (json && json.csrfToken) this.csrf = json.csrfToken;
    return { status: res.status, json, text };
  }
}
function agentOf(system) {
  if (system.includes("Research Agent")) return "research";
  if (system.includes("AI Chat agent")) return "chat";
  if (system.includes("Automation agent")) return "automation";
  if (system.includes("Coding Agent")) return "coding";
  return "unknown";
}
async function main() {
  const root = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
  const app = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
  for (const id of ["workflow-login-note", "workflow-main", "workflow-templates", "workflow-list",
    "workflow-name", "workflow-steps", "workflow-add-step", "workflow-new", "workflow-save",
    "workflow-run-input", "workflow-run", "workflow-status", "workflow-results"])
    ok(html.includes(`id="${id}"`), "workflow UI id " + id);
  ok(html.includes("Workflows · الأتمتة"), "workflow drawer heading");
  ok(html.includes("{{input}}") && html.includes("{{previous}}"), "placeholder help in drawer");
  ok(html.includes("/app.js?v=skills1") && html.includes("/styles.css?v=skills1"), "cache-bust skills1");
  for (const t of ["content-post", "business-idea", "study-summary"])
    ok(html.includes(`data-workflow-template="${t}"`), "template button " + t);
  ok(app.includes('"Content post"') && app.includes('"Business idea"') && app.includes('"Study summary"'),
    "three one-tap templates defined");
  const contentPost = app.slice(app.indexOf('"content-post"'), app.indexOf('"business-idea"'));
  ok(contentPost.indexOf('"research"') < contentPost.indexOf('"chat"') &&
     contentPost.indexOf('"chat"') < contentPost.indexOf('"automation"'),
    "Content post template is research -> chat -> automation");

  const chats = [];
  const mock = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c));
    req.on("end", () => {
      let json = null; try { json = JSON.parse(b || "{}"); } catch {}
      if (req.url.endsWith("/chat/completions")) {
        const system = json.messages.find((m) => m.role === "system").content;
        const user = json.messages.find((m) => m.role === "user").content;
        chats.push({ system, user, auth: req.headers.authorization || "", agent: agentOf(system) });
        if (user.includes("FAIL_STEP")) {
          res.writeHead(500, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: { message: "mock failure" } }));
        }
        const content = user.includes("LONG_OUTPUT") ? "L".repeat(6000) : `OUT(${user})`;
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ model: "mock-model", choices: [{ message: { content } }] }));
      }
      res.writeHead(404, { "Content-Type": "application/json" }); res.end("{}");
    });
  });
  const mockPort = await listen(mock);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-workflows-"));
  const dataFile = path.join(tmp, "data.json");
  const port = 3471;
  const child = spawn(process.execPath, ["server.js"], {
    cwd: root,
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: dataFile, SESSION_SECRET: "test-session-secret",
      DEMO_OPERATOR_FUNDED: "false",
      AI_API_KEY: "dummy-operator", AI_BASE_URL: `http://127.0.0.1:${mockPort}/v1`, AI_MODEL: "mock-model",
      POE_BASE_URL: `http://127.0.0.1:${mockPort}/v1` },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await waitHealth(port);

    // Anonymous: login required for every action
    const anon = new Client(port);
    await anon.req("/api/me");
    for (const body of [{ action: "list" },
      { action: "create", name: "x", steps: [{ agent: "chat", prompt: "{{input}}" }] },
      { action: "run", id: "nope", input: "hi" }]) {
      const r = await anon.req("/api/workflows", { method: "POST", body });
      ok(r.status === 401, "anonymous workflow " + body.action + " is 401");
    }

    const a = new Client(port);
    await a.req("/api/me");
    let r = await a.req("/api/auth/register", { method: "POST", body: { email: "a@example.com", password: "correct-horse-99" } });
    ok(r.status === 201, "register A");

    // CSRF: same cookies, no token header
    const noCsrf = await fetch(`http://127.0.0.1:${port}/api/workflows`, {
      method: "POST",
      headers: { "Content-Type": "application/json",
        Cookie: Object.entries(a.cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; ") },
      body: JSON.stringify({ action: "list" }),
    });
    ok(noCsrf.status === 403, "workflow POST without CSRF token is 403");

    r = await a.req("/api/workflows", { method: "POST", body: { action: "list" } });
    ok(r.status === 200 && r.json.workflows.length === 0 && r.json.limits.maxWorkflows === 10 &&
       r.json.limits.maxSteps === 5, "empty list with limits");

    // Validation caps
    const bad = [
      [{ name: "", steps: [{ agent: "chat", prompt: "x" }] }, "empty name rejected"],
      [{ name: "n".repeat(81), steps: [{ agent: "chat", prompt: "x" }] }, "name cap 80 enforced"],
      [{ name: "x", steps: [] }, "zero steps rejected"],
      [{ name: "x", steps: Array(6).fill({ agent: "chat", prompt: "x" }) }, "6 steps rejected (max 5)"],
      [{ name: "x", steps: [{ agent: "nope", prompt: "x" }] }, "invalid step agent rejected"],
      [{ name: "x", steps: [{ agent: "chat", prompt: "  " }] }, "empty step prompt rejected"],
      [{ name: "x", steps: [{ agent: "chat", prompt: "p".repeat(2001) }] }, "step prompt cap 2000 enforced"],
    ];
    for (const [body, name] of bad) {
      r = await a.req("/api/workflows", { method: "POST", body: { action: "create", ...body } });
      ok(r.status === 400, name);
    }
    r = await a.req("/api/workflows", { method: "POST", body: { action: "bogus" } });
    ok(r.status === 400, "invalid action rejected");

    // Memory note so a run can prove memory injection is reused
    r = await a.req("/api/memory", { method: "POST", body: { action: "add", title: "Dates shop", text: "I sell dates تمر from my phone" } });
    ok(r.status === 201, "memory note added");

    // Create + chaining + order + language/memory reuse
    r = await a.req("/api/workflows", { method: "POST", body: { action: "create", name: "Post chain", steps: [
      { agent: "research", prompt: "Research تمر facts about: {{input}}" },
      { agent: "chat", prompt: "Write a post about {{ input }} from: {{previous}}" },
      { agent: "automation", prompt: "Checklist for: {{previous}}" },
    ] } });
    ok(r.status === 201 && r.json.workflow.steps.length === 3, "create 3-step workflow");
    const chainId = r.json.workflow.id;

    const before = chats.length;
    r = await a.req("/api/workflows", { method: "POST", body: { action: "run", id: chainId, input: "التمر في الجزائر" } });
    ok(r.status === 200 && r.json.ok === true && r.json.results.length === 3, "run completes 3 steps");
    ok(r.json.results.every((s) => s.status === "completed"), "all steps completed");
    const runChats = chats.slice(before);
    ok(runChats.map((c) => c.agent).join(",") === "research,chat,automation", "steps run in order with their agents");
    ok(runChats[0].user.includes("التمر في الجزائر") && !runChats[0].user.includes("{{"), "{{input}} substituted in step 1");
    ok(runChats[1].user.includes(r.json.results[0].result), "{{previous}} is step 1 result in step 2");
    ok(runChats[1].user.includes("التمر في الجزائر"), "{{ input }} with spaces also substituted");
    ok(runChats[2].user.includes(r.json.results[1].result), "{{previous}} is step 2 result in step 3");
    ok(runChats.every((c) => c.system.includes("LANGUAGE RULE")), "same-language rule on every step");
    ok(runChats[0].system.includes("<<<USER_MEMORY>>>") && r.json.results[0].memoryUsed >= 1,
      "account memory injected like chat");
    ok(r.json.result === r.json.results[2].result, "final result is last step result");

    // Update
    r = await a.req("/api/workflows", { method: "POST", body: { action: "update", id: chainId, name: "Post chain v2", steps: [
      { agent: "coding", prompt: "Code for: {{input}}" },
    ] } });
    ok(r.status === 200 && r.json.workflow.name === "Post chain v2" && r.json.workflow.steps[0].agent === "coding",
      "update name and steps");
    r = await a.req("/api/workflows", { method: "POST", body: { action: "update", id: chainId, name: "x", steps: [] } });
    ok(r.status === 400, "update validation enforced");
    r = await a.req("/api/workflows", { method: "POST", body: { action: "list" } });
    ok(r.json.workflows[0].name === "Post chain v2", "failed update did not mutate workflow");

    // Error stop: step 2 fails, step 3 never runs, step 1 result kept
    r = await a.req("/api/workflows", { method: "POST", body: { action: "create", name: "Fragile", steps: [
      { agent: "chat", prompt: "First {{input}}" },
      { agent: "chat", prompt: "FAIL_STEP {{previous}}" },
      { agent: "chat", prompt: "Never {{previous}}" },
    ] } });
    const fragileId = r.json.workflow.id;
    const beforeFail = chats.length;
    r = await a.req("/api/workflows", { method: "POST", body: { action: "run", id: fragileId, input: "go" } });
    ok(r.status === 200 && r.json.ok === false && r.json.results.length === 2, "run stops on error with partial results");
    ok(r.json.results[0].status === "completed" && r.json.results[0].result.includes("First go"),
      "earlier step result kept after failure");
    ok(r.json.results[1].status === "failed" && /Step 2/.test(r.json.error), "failed step reported");
    ok(chats.length - beforeFail === 2, "step 3 never sent to provider");

    // BYOK from Advanced fields: request-only, never stored or returned
    const byokKey = "byok-workflow-secret-123";
    const beforeByok = chats.length;
    r = await a.req("/api/workflows", { method: "POST", body: { action: "run", id: chainId, input: "a counter app",
      provider: "poe", byok: { apiKey: byokKey } } });
    ok(r.status === 200 && r.json.ok === true && r.json.byok === true && r.json.provider === "poe", "BYOK workflow run");
    ok(chats[beforeByok].auth === `Bearer ${byokKey}`, "BYOK key sent to provider only");
    ok(!r.text.includes(byokKey), "BYOK key not returned");
    ok(!fs.readFileSync(dataFile, "utf8").includes(byokKey), "BYOK key NOT stored in JSON store");
    ok(!fs.readFileSync(dataFile, "utf8").includes("Post chain v2"), "workflow not readable in encrypted store file");
    const { makeStoreKeyring, decryptStorePayload } = require("../lib/store-crypto");
    ok(decryptStorePayload(makeStoreKeyring("test-session-secret", null), fs.readFileSync(dataFile, "utf8")).plaintext.includes("Post chain v2"), "workflow itself persisted in store (decrypted)");

    // Placeholder substitution caps
    r = await a.req("/api/workflows", { method: "POST", body: { action: "create", name: "Caps", steps: [
      { agent: "chat", prompt: "LONG_OUTPUT {{input}}" },
      { agent: "chat", prompt: "{{previous}}" },
    ] } });
    const capsId = r.json.workflow.id;
    const beforeCaps = chats.length;
    r = await a.req("/api/workflows", { method: "POST", body: { action: "run", id: capsId, input: "seed" } });
    ok(r.json.ok === true && chats[beforeCaps + 1].user.length === 4000,
      "{{previous}} capped at 4000 chars (provider returned 6000)");

    r = await a.req("/api/workflows", { method: "POST", body: { action: "create", name: "Repeat", steps: [
      { agent: "chat", prompt: "{{input}} ".repeat(100) },
    ] } });
    const repeatId = r.json.workflow.id;
    const beforeRepeat = chats.length;
    r = await a.req("/api/workflows", { method: "POST", body: { action: "run", id: repeatId, input: "x".repeat(4000) } });
    ok(r.json.ok === true && chats[beforeRepeat].user.length === 8000,
      "repeated {{input}} cannot exceed the 8000-char prompt cap");

    // Run validation
    r = await a.req("/api/workflows", { method: "POST", body: { action: "run", id: chainId, input: "  " } });
    ok(r.status === 400, "empty run input rejected");
    r = await a.req("/api/workflows", { method: "POST", body: { action: "run", id: chainId, input: "y".repeat(4001) } });
    ok(r.status === 400, "run input cap 4000 enforced");
    r = await a.req("/api/workflows", { method: "POST", body: { action: "run", id: chainId, input: "hi", provider: "nope" } });
    ok(r.status === 400, "invalid provider rejected");
    r = await a.req("/api/workflows", { method: "POST", body: { action: "run", id: "missing", input: "hi" } });
    ok(r.status === 404, "missing workflow run is 404");

    // Isolation: user B cannot see, edit, delete, or run A's workflow
    const b = new Client(port);
    await b.req("/api/me");
    await b.req("/api/auth/register", { method: "POST", body: { email: "b@example.com", password: "correct-horse-88" } });
    r = await b.req("/api/workflows", { method: "POST", body: { action: "list" } });
    ok(r.json.workflows.length === 0, "user B sees none of A's workflows");
    r = await b.req("/api/workflows", { method: "POST", body: { action: "update", id: chainId, name: "hacked", steps: [{ agent: "chat", prompt: "x" }] } });
    ok(r.status === 404, "user B cannot update A's workflow");
    r = await b.req("/api/workflows", { method: "POST", body: { action: "delete", id: chainId } });
    ok(r.status === 404, "user B cannot delete A's workflow");
    r = await b.req("/api/workflows", { method: "POST", body: { action: "run", id: chainId, input: "hi" } });
    ok(r.status === 404, "user B cannot run A's workflow");

    // Max 10 per user (A currently has 4)
    for (let i = 0; i < 6; i++) {
      r = await a.req("/api/workflows", { method: "POST", body: { action: "create", name: "Filler " + i,
        steps: [{ agent: "chat", prompt: "{{input}}" }] } });
      ok(r.status === 201, "filler workflow " + i + " created");
    }
    r = await a.req("/api/workflows", { method: "POST", body: { action: "list" } });
    ok(r.json.workflows.length === 10, "10 workflows stored");
    r = await a.req("/api/workflows", { method: "POST", body: { action: "create", name: "One too many",
      steps: [{ agent: "chat", prompt: "{{input}}" }] } });
    ok(r.status === 400, "11th workflow rejected");

    // Delete own, then create again under the cap
    r = await a.req("/api/workflows", { method: "POST", body: { action: "delete", id: fragileId } });
    ok(r.status === 200 && r.json.workflows.length === 9, "delete own workflow");
    r = await a.req("/api/workflows", { method: "POST", body: { action: "delete", id: fragileId } });
    ok(r.status === 404, "deleting twice is 404");
    r = await a.req("/api/workflows", { method: "POST", body: { action: "create", name: "Back under cap",
      steps: [{ agent: "automation", prompt: "Checklist: {{input}}" }] } });
    ok(r.status === 201 && r.json.workflows.length === 10, "create again after delete");

    console.log(passed + " assertions passed");
  } finally {
    child.kill(); mock.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
