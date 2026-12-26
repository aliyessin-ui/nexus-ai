"use strict";
/* Scheduled tasks (Phase 7) tests. Local mocks only, no real tokens. */
const http = require("node:http"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn } = require("node:child_process");
const root = path.join(__dirname, "..");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
function listen(s) { return new Promise(r => s.listen(0, "127.0.0.1", () => r(s.address().port))); }
async function waitHealth(port) {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) return; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error("server did not start");
}
class Client {
  constructor(port) { this.base = `http://127.0.0.1:${port}`; this.cookies = {}; this.csrf = ""; }
  async req(p, { method = "GET", body, headers = {} } = {}) {
    const h = { ...headers };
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
  async register(email) {
    await this.req("/api/me");
    const r = await this.req("/api/auth/register", { method: "POST", body: { email, password: "correct-horse-99" } });
    if (r.status !== 201) throw new Error("register failed: " + r.text);
    return r;
  }
  sched(body) { return this.req("/api/schedules", { method: "POST", body }); }
}
async function main() {
  const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
  const app = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
  const serverJs = fs.readFileSync(path.join(root, "server.js"), "utf8");
  ok(html.includes("Schedules · الجدولة"), "schedules drawer heading");
  for (const id of ["schedule-status", "schedule-list", "schedule-name", "schedule-prompt", "schedule-workflow", "schedule-frequency", "schedule-time", "schedule-timezone", "schedule-save", "schedule-inbox"])
    ok(html.includes(`id="${id}"`), "schedule UI id " + id);
  ok(/Save your automation provider key first/.test(html), "UI notes automation key required");
  ok(app.includes("/api/schedules") && app.includes("loadSchedules"), "app.js wires schedules");
  ok(serverJs.includes("startScheduleChecker") && serverJs.includes("timer.unref"), "60s unref checker present");

  // Pure next-run math extracted from server.js.
  const pure = serverJs.match(/\/\/ SCHEDULE_PURE_START([\s\S]*?)\/\/ SCHEDULE_PURE_END/)[1];
  const { computeNextRun, validTimeZone } = new Function(pure + "; return { computeNextRun, validTimeZone };")();
  ok(validTimeZone("Africa/Algiers") && !validTimeZone("Not/AZone") && !validTimeZone(""), "IANA timezone validation");
  let next = computeNextRun({ frequency: "daily", weekday: 1, time: "09:00", timezone: "Africa/Algiers" }, new Date("2026-12-23T07:00:00Z"));
  ok(next.toISOString() === "2026-12-23T08:00:00.000Z", "daily next run same day (Algiers UTC+1)");
  next = computeNextRun({ frequency: "daily", weekday: 1, time: "09:00", timezone: "Africa/Algiers" }, new Date("2026-12-23T09:00:00Z"));
  ok(next.toISOString() === "2026-12-24T08:00:00.000Z", "daily next run rolls to tomorrow");
  next = computeNextRun({ frequency: "weekly", weekday: 1, time: "09:00", timezone: "Africa/Algiers" }, new Date("2026-12-23T07:00:00Z")); // Wed
  ok(next.toISOString() === "2026-12-28T08:00:00.000Z", "weekly next run lands Monday");
  next = computeNextRun({ frequency: "daily", weekday: 1, time: "09:00", timezone: "America/New_York" }, new Date("2026-03-07T15:00:00Z"));
  ok(next.toISOString() === "2026-03-08T13:00:00.000Z", "DST spring-forward handled (EDT)");

  const chats = []; let mockActive = 0, mockMaxActive = 0;
  const mock = http.createServer((req, res) => {
    let b = ""; req.on("data", c => (b += c));
    req.on("end", () => {
      let json = null; try { json = JSON.parse(b || "{}"); } catch {}
      const send = (code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
      if (req.url.endsWith("/chat/completions")) {
        chats.push({ auth: req.headers.authorization || "", json });
        mockActive++; mockMaxActive = Math.max(mockMaxActive, mockActive);
        const slow = JSON.stringify(json).includes("SLOW");
        return setTimeout(() => { mockActive--; send(200, { model: "mock-model", choices: [{ message: { content: "scheduled mock result" } }] }); }, slow ? 500 : 0);
      }
      send(404, {});
    });
  });
  const mockPort = await listen(mock);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-sched-"));
  const port = 3493;
  const child = spawn(process.execPath, ["server.js"], {
    cwd: root,
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: path.join(tmp, "data.json"), NODE_ENV: "production",
      SESSION_SECRET: "test-session-secret-that-is-at-least-32-chars",
      PUBLIC_BASE_URL: "https://sahbi.example.test",
      POE_BASE_URL: `http://127.0.0.1:${mockPort}/v1`,
      GROQ_BASE_URL: `http://127.0.0.1:${mockPort}/v1`,
      SCHEDULE_CHECK_MS: "60000" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = ""; child.stdout.on("data", d => (log += d)); child.stderr.on("data", d => (log += d));
  try {
    await waitHealth(port);
    const anon = new Client(port); await anon.req("/api/me");
    let r = await anon.sched({ action: "list" });
    ok(r.status === 401, "anonymous schedules 401");

    const a = new Client(port); await a.register("sched-a@example.com");
    const b = new Client(port); await b.register("sched-b@example.com");

    r = await a.sched({ action: "create", name: "Bad tz", prompt: "hi", frequency: "daily", time: "09:00", timezone: "Not/AZone" });
    ok(r.status === 400, "invalid timezone rejected");
    r = await a.sched({ action: "create", name: "Both", prompt: "hi", workflowId: "x", frequency: "daily", time: "09:00", timezone: "Africa/Algiers" });
    ok(r.status === 400, "prompt+workflow both rejected");
    r = await a.sched({ action: "create", name: "Morning ideas", prompt: "Give me 3 ideas", frequency: "daily", time: "09:00", timezone: "Africa/Algiers" });
    ok(r.status === 201 && r.json.schedule.nextRun && r.json.automationReady === false, "create schedule, automation key not saved");
    const schedId = r.json.schedule.id;

    r = await b.sched({ action: "list" });
    ok(r.json.schedules.length === 0, "isolation: B sees no schedules");
    r = await b.sched({ action: "delete", id: schedId });
    ok(r.status === 404, "isolation: B cannot delete A's schedule");

    // Run without automation key: skipped, inbox entry, no provider call.
    r = await a.sched({ action: "run-now", id: schedId });
    ok(r.status === 200 && r.json.status === "needs-provider-key" && chats.length === 0, "no key: skipped needs-provider-key, no AI call");
    ok(r.json.inbox.length === 1 && r.json.inbox[0].status === "needs-provider-key", "skip recorded in inbox");

    // Save automation provider key (stored encrypted).
    r = await a.req("/api/automation-key", { method: "POST", body: { action: "save", provider: "poe", providerApiKey: "fake-provider-key-123", model: "mock-model" } });
    ok(r.status === 200 && r.json.configured === true && !JSON.stringify(r.json).includes("fake-provider-key-123"), "automation key saved, never returned");

    // Due run path: provider called with stored key, result to inbox.
    r = await a.sched({ action: "run-now", id: schedId });
    ok(r.status === 200 && r.json.status === "completed" && r.json.result.includes("scheduled mock result"), "run-now completes with automation key: " + r.text);
    ok(chats.length === 1 && chats[0].auth.includes("fake-provider-key-123"), "stored encrypted provider key used");
    ok(r.json.inbox[0].status === "completed" && r.json.schedule.lastStatus === "completed" && Date.parse(r.json.schedule.nextRun) > Date.now(), "inbox + nextRun advanced");
    const inboxId = r.json.inbox[0].id;
    r = await a.sched({ action: "inbox-read", id: inboxId });
    ok(r.json.inbox.find(x => x.id === inboxId).read === true, "inbox mark read");
    r = await a.sched({ action: "inbox-delete", id: inboxId });
    ok(!r.json.inbox.some(x => x.id === inboxId), "inbox delete");

    // Workflow schedule.
    r = await a.req("/api/workflows", { method: "POST", body: { action: "create", name: "Chain", steps: [{ agent: "chat", prompt: "Step one {{input}}" }, { agent: "chat", prompt: "Step two {{previous}}" }] } });
    ok(r.status === 201, "workflow created");
    const wfId = r.json.workflow.id;
    r = await a.sched({ action: "create", name: "Weekly chain", workflowId: wfId, input: "templates", frequency: "weekly", weekday: 1, time: "08:30", timezone: "Africa/Algiers" });
    ok(r.status === 201, "workflow schedule created");
    const wfSchedId = r.json.schedule.id;
    const chatsBefore = chats.length;
    r = await a.sched({ action: "run-now", id: wfSchedId });
    ok(r.json.status === "completed" && chats.length === chatsBefore + 2, "workflow schedule runs both steps: " + r.text.slice(0,300));

    // Toggle + update + delete.
    r = await a.sched({ action: "toggle", id: schedId, enabled: false });
    ok(r.json.schedule.enabled === false, "toggle off");
    r = await a.sched({ action: "update", id: schedId, name: "Morning ideas 2", prompt: "Give me 5 ideas", frequency: "weekly", weekday: 5, time: "10:00", timezone: "Europe/Paris" });
    ok(r.status === 200 && r.json.schedule.name === "Morning ideas 2" && r.json.schedule.timezone === "Europe/Paris", "update schedule");
    r = await a.sched({ action: "delete", id: schedId });
    ok(!r.json.schedules.some(s => s.id === schedId), "delete schedule");
    ok(!log.includes("fake-provider-key-123"), "secrets never logged");

    // Concurrent run-now on the same schedule: one runs, one gets busy,
    // provider is charged once.
    r = await a.sched({ action: "create", name: "Slow one", prompt: "SLOW prompt", frequency: "daily", time: "09:00", timezone: "UTC" });
    const slowId = r.json.schedule.id;
    const chatsBeforeSlow = chats.length;
    const [r1, r2] = await Promise.all([a.sched({ action: "run-now", id: slowId }), a.sched({ action: "run-now", id: slowId })]);
    const statuses = [r1.status, r2.status].sort();
    ok(statuses[0] === 200 && statuses[1] === 409, "concurrent run-now: one 200, one 409 busy");
    ok([r1, r2].some(x => x.json.code === "schedule_busy"), "busy response has schedule_busy code");
    ok(chats.length === chatsBeforeSlow + 1, "concurrent run-now charged provider once");

    // Downtime restart: seed due/invalid/missed schedules in the store,
    // restart, checker (initial + 1s interval) must handle all visibly.
    child.kill();
    await new Promise(r => child.once("exit", r));
    const dataFile = path.join(tmp, "data.json");
    const { makeStoreKeyring, decryptStorePayload } = require("../lib/store-crypto");
    const stored = JSON.parse(decryptStorePayload(makeStoreKeyring("test-session-secret-that-is-at-least-32-chars", null), fs.readFileSync(dataFile, "utf8")).plaintext);
    const userA = stored.users.find(u => u.email === "sched-a@example.com");
    const template = userA.schedules[0];
    const mk = (name, prompt, nextRun) => ({ ...template, id: "seed-" + name, name, prompt, workflowId: null, enabled: true, nextRun, lastStatus: null, lastError: null });
    userA.schedules = [
      mk("due1", "SLOW due1", new Date(Date.now() - 60000).toISOString()),
      mk("due2", "SLOW due2", new Date(Date.now() - 60000).toISOString()),
      mk("due3", "SLOW due3", new Date(Date.now() - 60000).toISOString()),
      mk("due4", "SLOW due4", new Date(Date.now() - 60000).toISOString()),
      mk("broken", "never runs", "not-a-date"),
      mk("missedone", "catch up please", new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString()),
    ];
    userA.scheduleInbox = [];
    fs.writeFileSync(dataFile, JSON.stringify(stored));
    mockActive = 0; mockMaxActive = 0;
    const chatsBeforeDue = chats.length;
    const child2 = spawn(process.execPath, ["server.js"], {
      cwd: root,
      env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: dataFile,
        SESSION_SECRET: "test-session-secret-that-is-at-least-32-chars",
        PUBLIC_BASE_URL: "https://sahbi.example.test",
        POE_BASE_URL: `http://127.0.0.1:${mockPort}/v1`,
        OPENAI_BASE_URL: `http://127.0.0.1:${mockPort}/v1`,
        SCHEDULE_CHECK_MS: "1000" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let log2 = ""; child2.stdout.on("data", d => (log2 += d)); child2.stderr.on("data", d => (log2 += d));
    try {
      await waitHealth(port);
      let payload = null;
      for (let i = 0; i < 80; i++) {
        const rr = await a.sched({ action: "list" });
        payload = rr.json;
        const broken = payload.schedules.find(x => x.id === "seed-broken");
        const missed = payload.inbox.find(x => x.scheduleId === "seed-missedone" && x.status === "missed");
        const done = payload.schedules.filter(x => x.id.startsWith("seed-due") && x.lastStatus === "completed").length;
        const missedDone = payload.schedules.find(x => x.id === "seed-missedone" && x.lastStatus === "completed");
        if (broken && broken.enabled === false && missed && done === 4 && missedDone) break;
        await new Promise(r => setTimeout(r, 250));
      }
      const broken = payload.schedules.find(x => x.id === "seed-broken");
      ok(broken.enabled === false && broken.lastStatus === "invalid-next-run" && /Invalid nextRun/.test(broken.lastError || ""), "invalid nextRun: disabled visibly with lastError");
      ok(payload.inbox.some(x => x.scheduleId === "seed-broken" && x.status === "invalid-next-run"), "invalid nextRun recorded in inbox");
      ok(log2.includes("invalid nextRun"), "invalid nextRun logged");
      const missedEntry = payload.inbox.find(x => x.scheduleId === "seed-missedone" && x.status === "missed");
      ok(Boolean(missedEntry) && /Missed 3 scheduled runs/.test(missedEntry.result), "missed runs during downtime recorded in inbox with count");
      const missedSched = payload.schedules.find(x => x.id === "seed-missedone");
      ok(Boolean(missedSched.lastMissedAt) && missedSched.lastStatus === "completed", "missed schedule caught up once, lastMissedAt set: " + JSON.stringify(missedSched) + " inbox=" + JSON.stringify(payload.inbox.filter(x=>x.scheduleId==="seed-missedone")));
      ok(payload.schedules.filter(x => x.id.startsWith("seed-due") && x.lastStatus === "completed").length === 4, "all due schedules completed after restart");
      ok(mockMaxActive >= 2 && mockMaxActive <= 3, `due runs parallel with cap 3 (max concurrent ${mockMaxActive})`);
      ok(chats.length === chatsBeforeDue + 5, "due+missed catch-up charged once each, broken never charged");
      // Resume fixes the broken schedule visibly.
      r = await a.sched({ action: "toggle", id: "seed-broken", enabled: true });
      ok(r.json.schedule.enabled === true && !r.json.schedule.lastError && Date.parse(r.json.schedule.nextRun) > Date.now(), "resume recomputes nextRun and clears lastError");
    } finally { child2.kill(); }

  } finally {
    child.kill(); mock.close();
  }
  console.log(`\n${passed} assertions passed`);
}
main().catch(err => { console.error(err); process.exit(1); });
