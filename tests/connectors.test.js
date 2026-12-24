"use strict";
/* OpenClaw / Metricool / JellyKit connector tests (per-user BYOK).
   Local mocks only: no real tokens, no live services, nothing posted. */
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
  async req(p, { method = "GET", body, headers = {} } = {}) {
    const h = { ...headers };
    if (Object.keys(this.cookies).length) h.Cookie = Object.entries(this.cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; ");
    if (method !== "GET" && this.csrf && !h["X-CSRF-Token"]) h["X-CSRF-Token"] = this.csrf;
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

async function main() {
  const seen = [];
  const mock = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c));
    req.on("end", () => {
      let json = null; try { json = JSON.parse(b || "{}"); } catch {}
      seen.push({ url: req.url, method: req.method, auth: req.headers.authorization || "", mcAuth: req.headers["x-mc-auth"] || "", body: json });
      const send = (o, headers = {}) => { res.writeHead(200, { "Content-Type": "application/json", ...headers }); res.end(JSON.stringify(o)); };
      if (req.url === "/mcp") {
        if (json.method === "initialize") return send({ jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-03-26", capabilities: {} } }, { "Mcp-Session-Id": "mock-session" });
        if (json.method === "notifications/initialized") { res.writeHead(202); return res.end(); }
        if (json.method === "tools/call") return send({ jsonrpc: "2.0", id: 1, result: { structuredContent: { tools: [
          { name: "JSON Formatter", description: "Format JSON locally", url: "https://jellykit.net/tools/json-formatter/" },
          { name: "Evil", description: "bad link", url: "https://evil.example.com/x" },
        ] } } });
        return send({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "nope" } });
      }
      if (req.url.startsWith("/api/admin/simpleProfiles")) return send([{ id: 42, label: "My Brand" }]);
      if (req.url.startsWith("/api/v2/scheduler/posts") && req.method === "GET") return send([{ id: 7, text: "hello post", publicationDate: { dateTime: "2026-12-24T19:30:00" }, autoPublish: false }]);
      if (req.url.startsWith("/api/v2/scheduler/posts") && req.method === "POST") return send({ id: 99 });
      if (req.url.endsWith("/chat/completions")) return send({ model: "openclaw", choices: [{ message: { content: "OpenClaw mock answer" } }] });
      res.writeHead(404, { "Content-Type": "application/json" }); res.end("{}");
    });
  });
  const mockPort = await listen(mock);
  const mockBase = `http://127.0.0.1:${mockPort}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-conn-"));
  const children = [];
  async function start(port, env) {
    const child = spawn(process.execPath, ["server.js"], {
      cwd: path.join(__dirname, ".."),
      env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: path.join(tmp, `data-${port}.json`), SESSION_SECRET: "test-session-secret", ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.push(child); await waitHealth(port); return child;
  }
  try {
    // Operator env tokens/ids/base URL are set on purpose: Metricool and
    // OpenClaw are per-user BYOK, so the server must ignore all of them.
    // OPENCLAW_ALLOW_LOCAL=true lets the user's own http loopback gateway
    // (here: the mock) through; METRICOOL_BASE_URL is the env-only
    // loopback test override for the fixed Metricool host.
    await start(3431, {
      DEMO_OPERATOR_FUNDED: "true",
      JELLYKIT_MCP_URL: `${mockBase}/mcp`,
      METRICOOL_BASE_URL: `${mockBase}/api`,
      METRICOOL_TOKEN: "operator-metricool-token",
      METRICOOL_USER_ID: "999", METRICOOL_BLOG_ID: "888",
      OPENCLAW_BASE_URL: `${mockBase}/v1`,
      OPENCLAW_TOKEN: "operator-openclaw-token",
      OPENCLAW_API_KEY: "operator-openclaw-key",
      OPENCLAW_ALLOW_LOCAL: "true",
      ADMIN_BOOTSTRAP_TOKEN: "admin-test",
    });
    const c = new Client(3431);
    let r = await c.req("/api/me");
    ok(r.status === 200 && c.csrf, "csrf issued");
    const hosted = Boolean(r.json && "plan" in r.json);

    r = await c.req("/api/connectors");
    const chips = Object.fromEntries((r.json.connectors || []).map((x) => [x.id, x.configured]));
    ok(chips.jellykit === true && chips.metricool === true, "jellykit+metricool chips available");
    const mcChip = (r.json.connectors || []).find((x) => x.id === "metricool");
    ok(mcChip && mcChip.byokOnly === true, "metricool chip shows BYOK available");
    const oc = (r.json.providers || []).find((p) => p.id === "openclaw");
    ok(oc && oc.configured === true && oc.byokOnly === true && oc.defaultModel === "openclaw", "openclaw provider BYOK available");
    ok(!JSON.stringify(r.json).includes("operator-metricool-token") && !JSON.stringify(r.json).includes("operator-openclaw-token"), "operator tokens never returned");
    ok(!/METRICOOL_|OPENCLAW_/.test(JSON.stringify(oc) + JSON.stringify(mcChip)), "no env names in metricool/openclaw chips");

    // JellyKit search (no login needed, CSRF required)
    r = await c.req("/api/jellykit", { method: "POST", body: { query: "json formatter" } });
    ok(r.status === 200 && r.json.tools.length === 2 && r.json.tools[0].url.startsWith("https://jellykit.net/"), "jellykit search results");
    ok(r.json.tools[1].url === null, "jellykit non-jellykit url dropped");
    ok(seen.some((x) => x.url === "/mcp" && x.body.method === "tools/call" && x.body.params.name === "jellykit_search_tools"), "jellykit MCP tools/call used");

    const mc = { token: "user-metricool-token", userId: "111", blogId: "222" };
    // Metricool requires login, even with BYOK credentials
    r = await c.req("/api/metricool", { method: "POST", body: { action: "brands", ...mc } });
    ok(r.status === 401 || r.status === 403, "metricool requires login/plan");

    r = await c.req("/api/auth/register", { method: "POST", body: { email: "conn@example.com", password: "test-password-123" } });
    ok(r.status === 201, "register for metricool/openclaw");
    if (hosted) {
      r = await c.req("/api/admin/grant-plan", { method: "POST", body: { email: "conn@example.com", plan: "pro" }, headers: { "X-Admin-Token": "admin-test" } });
      ok(r.status === 200, "grant pro for metricool test");
    }

    // Missing per-user token: 400, and the operator env token is NOT used
    r = await c.req("/api/metricool", { method: "POST", body: { action: "brands" } });
    ok(r.status === 400, "metricool missing BYOK token 400 (env token ignored)");
    r = await c.req("/api/metricool", { method: "POST", body: { action: "brands", token: mc.token } });
    ok(r.status === 400, "metricool missing userId/blogId 400");
    ok(!seen.some((x) => x.mcAuth === "operator-metricool-token"), "operator metricool token never forwarded");

    r = await c.req("/api/metricool", { method: "POST", body: { action: "brands", ...mc } });
    ok(r.status === 200 && r.json.brands[0].name === "My Brand", "metricool brands with BYOK token");
    ok(!r.text.includes(mc.token), "metricool token not in response");
    r = await c.req("/api/metricool", { method: "POST", body: { action: "posts", ...mc } });
    ok(r.status === 200 && r.json.posts[0].text === "hello post", "metricool scheduled posts");
    ok(seen.some((x) => x.mcAuth === "user-metricool-token" && x.url.includes("blogId=222") && x.url.includes("userId=111")), "per-request metricool token+ids forwarded to mock");
    ok(!seen.some((x) => x.url.includes("blogId=888") || x.url.includes("userId=999")), "operator metricool ids ignored");

    r = await c.req("/api/metricool", { method: "POST", body: { action: "schedule", ...mc, text: "hi", dateTime: "2026-12-24T19:30", timezone: "Africa/Algiers", networks: ["instagram"], autoPublish: true } });
    ok(r.status === 400, "metricool auto-publish needs confirm");
    r = await c.req("/api/metricool", { method: "POST", body: { action: "schedule", ...mc, text: "hi draft", dateTime: "2026-12-24T19:30", timezone: "Africa/Algiers", networks: ["instagram"] } });
    ok(r.status === 200 && r.json.autoPublish === false, "metricool draft schedule");
    r = await c.req("/api/metricool", { method: "POST", body: { action: "schedule", ...mc, text: "hi live", dateTime: "2026-12-24T19:30", timezone: "Africa/Algiers", networks: ["instagram"], autoPublish: true, confirm: true } });
    ok(r.status === 200 && r.json.autoPublish === true, "metricool confirmed auto-publish schedule");
    const sched = seen.filter((x) => x.url.startsWith("/api/v2/scheduler/posts") && x.method === "POST");
    ok(sched.length === 2 && sched[0].body.autoPublish === false && sched[1].body.autoPublish === true, "metricool upstream autoPublish flags");

    // OpenClaw without BYOK: 400, operator env token/base URL ignored
    r = await c.req("/api/chat", { method: "POST", body: { agent: "chat", prompt: "hello", provider: "openclaw" } });
    ok(r.status === 400, "openclaw without BYOK 400 (env token/base ignored)");
    r = await c.req("/api/chat", { method: "POST", body: { agent: "chat", prompt: "hello", provider: "openclaw", byok: { apiKey: "user-openclaw-token" } } });
    ok(r.status === 400, "openclaw BYOK token without base URL 400");
    ok(!seen.some((x) => x.auth.includes("operator-openclaw")), "operator openclaw token never forwarded");

    // OpenClaw BYOK: user's token + base URL forwarded to their gateway
    r = await c.req("/api/chat", { method: "POST", body: { agent: "chat", prompt: "hello", provider: "openclaw", byok: { apiKey: "user-openclaw-token", baseUrl: `${mockBase}/v1` } } });
    ok(r.status === 200 && r.json.provider === "openclaw" && r.json.byok === true && /OpenClaw mock/.test(r.json.result), "openclaw BYOK chat routed to user gateway");
    ok(seen.some((x) => x.url.endsWith("/chat/completions") && x.auth === "Bearer user-openclaw-token" && x.body.model === "openclaw"), "openclaw BYOK token+model forwarded to mock gateway");
    ok(!r.text.includes("user-openclaw-token") && !r.text.includes(mockBase), "openclaw token and base URL not in response");

    // SSRF: private/loopback/metadata https and non-loopback http blocked
    for (const [baseUrl, name] of [
      ["https://127.0.0.1:18789/v1", "openclaw SSRF loopback https blocked"],
      ["https://169.254.169.254/latest/meta-data", "openclaw SSRF metadata IP blocked"],
      ["https://10.0.0.5/v1", "openclaw SSRF private IP blocked"],
      ["https://[::ffff:7f00:1]/v1", "openclaw SSRF ipv4-mapped loopback blocked"],
      ["http://example.com/v1", "openclaw http non-loopback blocked"],
    ]) {
      r = await c.req("/api/chat", { method: "POST", body: { agent: "chat", prompt: "hello", provider: "openclaw", byok: { apiKey: "user-openclaw-token", baseUrl } } });
      ok(r.status === 400, name);
    }

    // Second server: local gateways NOT enabled, operator env still set.
    await start(3432, {
      DEMO_OPERATOR_FUNDED: "true", ADMIN_BOOTSTRAP_TOKEN: "admin-test",
      METRICOOL_TOKEN: "operator-metricool-token", METRICOOL_USER_ID: "999", METRICOOL_BLOG_ID: "888",
      OPENCLAW_BASE_URL: `${mockBase}/v1`, OPENCLAW_TOKEN: "operator-openclaw-token",
      OPENCLAW_ALLOW_LOCAL: "false",
    });
    const c2 = new Client(3432);
    await c2.req("/api/me");
    r = await c2.req("/api/connectors");
    const chips2 = Object.fromEntries((r.json.connectors || []).map((x) => [x.id, x.configured]));
    const oc2 = (r.json.providers || []).find((p) => p.id === "openclaw");
    ok(chips2.metricool === true && chips2.jellykit === true && oc2.configured === true && oc2.byokOnly === true, "BYOK chips available without operator config");
    r = await c2.req("/api/auth/register", { method: "POST", body: { email: "conn2@example.com", password: "test-password-123" } });
    ok(r.status === 201, "register on second server");
    if (hosted) await c2.req("/api/admin/grant-plan", { method: "POST", body: { email: "conn2@example.com", plan: "pro" }, headers: { "X-Admin-Token": "admin-test" } });
    r = await c2.req("/api/metricool", { method: "POST", body: { action: "brands" } });
    ok(r.status === 400, "metricool env token ignored on second server too");
    r = await c2.req("/api/chat", { method: "POST", body: { agent: "chat", prompt: "hello", provider: "openclaw" } });
    ok(r.status === 400, "openclaw env token/base ignored on second server too");
    r = await c2.req("/api/chat", { method: "POST", body: { agent: "chat", prompt: "hello", provider: "openclaw", byok: { apiKey: "user-openclaw-token", baseUrl: `${mockBase}/v1` } } });
    ok(r.status === 400, "openclaw http loopback blocked when local gateways not enabled");

    console.log(`${passed} assertions passed`);
  } finally {
    children.forEach((ch) => ch.kill());
    mock.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch((err) => { console.error(err.message); process.exit(1); });
