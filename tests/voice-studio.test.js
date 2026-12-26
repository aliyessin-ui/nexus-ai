"use strict";
/* Voice Studio tests: browser speech UI + per-user VoiceStudio server
   connector (BYOK). Local mock only: no real token, no live server.
   Languages must be exactly the 77 Sahbi languages — no extras. */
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
    return { status: res.status, json, text, headers: res.headers };
  }
}

async function main() {
  const root = path.join(__dirname, "..");
  const appJs = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
  const indexHtml = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
  const serverJs = fs.readFileSync(path.join(root, "server.js"), "utf8");

  // --- Language filter: exactly the Sahbi list, reused, no extras ---
  const langBlock = appJs.split("const els = {")[0];
  const codes = [...langBlock.matchAll(/\{ code: "([^"]+)", english:/g)].map((m) => m[1]);
  ok(codes.length === 77, `Sahbi language list has 77 languages (got ${codes.length})`);
  ok(codes[0] === "darija" && codes.includes("ar") && codes.includes("zgh") && codes.includes("fr") && codes.includes("en"), "Darija/Arabic/Tamazight/French/English present");
  ok(appJs.includes("LANGUAGES.forEach((language) => {") && appJs.includes("els.voiceLanguage.appendChild(option)"), "voice language select built only from LANGUAGES");
  ok(appJs.includes('els.voiceLanguage.value = "darija"'), "voice language defaults to Darija");
  const serverCodes = [...serverJs.match(/SAHBI_LANGUAGE_CODES = new Set\(\[([^\]]+)\]\)/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  ok(serverCodes.length === 77 && serverCodes.join(",") === codes.join(","), "server accepts exactly the same 77 language codes");

  // --- Browser voice UI guards ---
  for (const id of ["voice-tool", "voice-language", "voice-text", "voice-rate", "voice-pitch", "voice-speak", "voice-stop",
    "voice-dictate", "voice-to-composer", "voice-record", "voice-record-stop", "voice-record-download", "voice-audio",
    "voice-server-url", "voice-server-token", "voice-server-model", "voice-server-voice",
    "voice-server-health", "voice-server-speak", "voice-server-download", "voice-output"]) {
    ok(indexHtml.includes(`id="${id}"`), `voice UI #${id} present`);
  }
  ok(indexHtml.includes("Voice Studio · الصوت") && indexHtml.includes("?v=skills1"), "voice tool title + cache-bust skills1");
  ok(indexHtml.includes("Clone only your own voice"), "voice cloning consent note in UI");
  ok(appJs.includes("speechSynthesis") && appJs.includes("SpeechSynthesisUtterance"), "browser text-to-speech wired");
  ok(appJs.includes("webkitSpeechRecognition") && appJs.includes("not supported in this browser"), "dictation with honest unsupported message");
  ok(appJs.includes("getUserMedia") && appJs.includes("MediaRecorder"), "microphone recording wired (permission on tap)");
  ok(!appJs.includes("localStorage.setItem(\"sahbi-ai-voice"), "voice token/url never written to localStorage");

  // --- Mock VoiceStudio server ---
  const seen = [];
  const audioBytes = Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x21]); // fake mp3 header
  const mock = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c));
    req.on("end", () => {
      let json = null; try { json = JSON.parse(b || "{}"); } catch {}
      seen.push({ url: req.url, method: req.method, auth: req.headers.authorization || "", body: json });
      if (req.url === "/v1/models") {
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ data: [{ id: "omnivoice" }, { id: "voicestudio" }] }));
      }
      if (req.url === "/v1/audio/speech" && req.method === "POST") {
        res.writeHead(200, { "Content-Type": "audio/mpeg" });
        return res.end(audioBytes);
      }
      res.writeHead(404, { "Content-Type": "application/json" }); res.end("{}");
    });
  });
  const mockPort = await listen(mock);
  const mockBase = `http://127.0.0.1:${mockPort}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-voice-"));
  const voicePortServer = http.createServer();
  const voicePort = await listen(voicePortServer);
  await new Promise((r) => voicePortServer.close(r));
  const dataFile = path.join(tmp, "data.json");
  const child = spawn(process.execPath, ["server.js"], {
    cwd: root,
    env: {
      PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(voicePort), DATA_FILE: dataFile,
      SESSION_SECRET: "test-session-secret-voice-studio-123456",
      VOICESTUDIO_ALLOW_LOCAL: "true", // lets the BYOK mock server be http loopback
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let serverLog = "";
  child.stdout.on("data", (c) => (serverLog += c));
  child.stderr.on("data", (c) => (serverLog += c));
  try {
    await waitHealth(voicePort);
    const c = new Client(voicePort);
    let r = await c.req("/api/me");
    ok(r.status === 200 && c.csrf, "csrf issued");

    r = await c.req("/");
    ok(r.status === 200 && r.text.includes('id="voice-tool"'), "homepage serves Voice Studio tool");
    ok(String(r.headers.get("permissions-policy") || "").includes("microphone=(self)"), "microphone allowed for self only");

    r = await c.req("/api/connectors");
    const chip = (r.json.connectors || []).find((x) => x.id === "voicestudio");
    ok(chip && chip.configured === true && chip.byok === true, "Voice Studio BYOK connector chip");

    // CSRF required
    const bare = new Client(voicePort);
    r = await bare.req("/api/voicestudio", { method: "POST", body: { action: "health", baseUrl: mockBase, language: "ar" } });
    ok(r.status === 403, "voicestudio requires CSRF");

    // Language filter enforced server-side: non-Sahbi language rejected, nothing sent
    const seenBefore = seen.length;
    r = await c.req("/api/voicestudio", { method: "POST", body: { action: "speech", baseUrl: mockBase, language: "xx-not-sahbi", text: "hello" } });
    ok(r.status === 400 && seen.length === seenBefore, "non-Sahbi language rejected, nothing sent upstream");

    // SSRF guards
    r = await c.req("/api/voicestudio", { method: "POST", body: { action: "health", baseUrl: "https://169.254.169.254", language: "ar" } });
    ok(r.status === 400, "metadata IP blocked");
    r = await c.req("/api/voicestudio", { method: "POST", body: { action: "health", baseUrl: "https://10.0.0.5:3900", language: "ar" } });
    ok(r.status === 400, "private IP blocked");
    r = await c.req("/api/voicestudio", { method: "POST", body: { action: "health", baseUrl: "http://example.com", language: "ar" } });
    ok(r.status === 400, "plain http public URL blocked");
    r = await c.req("/api/voicestudio", { method: "POST", body: { action: "health", baseUrl: "https://user:pass@example.com", language: "ar" } });
    ok(r.status === 400, "embedded credentials blocked");

    // Health with per-request token
    r = await c.req("/api/voicestudio", { method: "POST", body: { action: "health", baseUrl: `${mockBase}/v1`, token: "user-voice-token", language: "darija" } });
    ok(r.status === 200 && r.json.models.includes("omnivoice"), "voicestudio health lists models");
    ok(seen.some((x) => x.url === "/v1/models" && x.auth === "Bearer user-voice-token"), "user token forwarded per request");
    ok(!r.text.includes("user-voice-token"), "token not in health response");

    // Speech: audio proxied back as base64, language/model/voice forwarded
    r = await c.req("/api/voicestudio", {
      method: "POST",
      body: { action: "speech", baseUrl: mockBase, token: "user-voice-token", language: "ar", text: "مرحبا بالعالم", model: "omnivoice", voice: "default" },
    });
    ok(r.status === 200 && r.json.contentType === "audio/mpeg" && r.json.format === "mp3", "speech returns audio metadata");
    ok(Buffer.from(r.json.audioBase64, "base64").equals(audioBytes), "speech audio bytes proxied intact");
    const speechCall = seen.find((x) => x.url === "/v1/audio/speech");
    ok(speechCall && speechCall.body.input === "مرحبا بالعالم" && speechCall.body.language === "ar"
      && speechCall.body.model === "omnivoice" && speechCall.body.response_format === "mp3",
      "speech payload carries text + Sahbi language + model");
    ok(!r.text.includes("user-voice-token"), "token not in speech response");

    // Validation
    r = await c.req("/api/voicestudio", { method: "POST", body: { action: "speech", baseUrl: mockBase, language: "fr", text: "" } });
    ok(r.status === 400, "empty speech text rejected");
    r = await c.req("/api/voicestudio", { method: "POST", body: { action: "clone-everything", baseUrl: mockBase, language: "fr" } });
    ok(r.status === 400, "unknown action rejected");

    // Token never persisted or logged
    const stored = fs.existsSync(dataFile) ? fs.readFileSync(dataFile, "utf8") : "";
    ok(!stored.includes("user-voice-token"), "token not persisted in store");
    ok(!serverLog.includes("user-voice-token"), "token not in server log");
  } finally {
    child.kill();
    mock.close();
  }
  console.log(`\n${passed} assertions passed`);
}
main().catch((err) => { console.error(err); process.exit(1); });
