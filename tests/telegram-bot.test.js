"use strict";
/* Per-user Telegram bot tests. Local mocks only: no real bot token, no
   real provider key, nothing sent to Telegram. */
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

const BOT_TOKEN = "123456789:AAEtest-token_1234567890abcd";
const BAD_TOKEN = "123456789:AAbadtoken_1234567890abcd";
const PROVIDER_KEY = "poe-user-key-SECRET123";

async function main() {
  const root = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
  const appJs = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
  const serverJs = fs.readFileSync(path.join(root, "server.js"), "utf8");
  for (const id of ["telegram-bot-panel", "telegram-bot-token", "telegram-bot-provider",
    "telegram-bot-provider-key", "telegram-bot-model", "telegram-bot-connect",
    "telegram-bot-disconnect", "telegram-bot-status", "telegram-bot-link-code"])
    ok(html.includes(`id="${id}"`), "telegram bot UI id " + id);
  ok(html.includes("Telegram bot") && html.includes("@BotFather") && html.includes("/newbot"), "BotFather steps in drawer");
  ok(/type="password" id="telegram-bot-token"/.test(html), "bot token is a password field");
  ok(/type="password" id="telegram-bot-provider-key"/.test(html), "provider key is a password field");
  for (const provider of ["poe", "openai", "openrouter", "groq", "deepseek"])
    ok(html.includes(`<option value="${provider}">`), "provider option " + provider);
  ok(html.includes("/app.js?v=skills1") && html.includes("/styles.css?v=skills1"), "cache-bust skills1");
  ok(appJs.includes("/api/telegram-bot"), "frontend calls telegram-bot API");
  ok(serverJs.includes("aes-256-gcm") && serverJs.includes("hkdfSync"), "AES-256-GCM + HKDF key derivation in server");
  ok(serverJs.includes('loopbackOverride(env("TELEGRAM_BOT_API_BASE_URL")) || "https://api.telegram.org"'),
    "Telegram API host fixed, env-only loopback mock override");
  // Open-source edition guardrails: no paid-tier/checkout code and no
  // Instagram agent feature. (Metricool's pre-existing network list is a
  // scheduling target, not an Instagram feature of Nexus itself.)
  const allCode = serverJs + appJs + html;
  ok(!/polar/i.test(allCode), "no Polar anywhere");
  ok(!/\/api\/plans|checkout|pricing/i.test(allCode), "no plans/checkout/pricing");
  ok(!/instagram-agent|\/ig-[a-z]/i.test(allCode), "no Instagram agent / ig modes");

  const telegramCalls = [], aiCalls = [], sent = [];
  const mock = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c));
    req.on("end", () => {
      let json = null; try { json = JSON.parse(b || "{}"); } catch {}
      const send = (status, o) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
      const tg = req.url.match(/^\/bot([^/]+)\/(\w+)$/);
      if (tg) {
        const [, token, method] = tg;
        telegramCalls.push({ token, method, body: json });
        if (method === "getMe") {
          if (token.includes("badtoken")) return send(401, { ok: false, description: "Unauthorized" });
          return send(200, { ok: true, result: { id: 777001, is_bot: true, username: "nexus_test_bot", first_name: "Nexus Test" } });
        }
        if (method === "sendMessage") { sent.push(json); return send(200, { ok: true, result: { message_id: sent.length } }); }
        return send(200, { ok: true, result: true }); // setWebhook / deleteWebhook
      }
      if (req.url.endsWith("/chat/completions")) {
        aiCalls.push({ auth: req.headers.authorization || "", body: json });
        return send(200, { model: json.model, choices: [{ message: { content: "Mock reply in your language ✓" } }] });
      }
      return send(404, {});
    });
  });
  const mockPort = await listen(mock);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-tgbot-"));
  const dataFile = path.join(tmp, "data.json");
  const children = [];
  const baseEnv = {
    SESSION_SECRET: "test-session-secret-at-least-32-chars-long",
    PUBLIC_BASE_URL: "https://nexus.example.com",
    TELEGRAM_BOT_API_BASE_URL: `http://127.0.0.1:${mockPort}`,
    POE_BASE_URL: `http://127.0.0.1:${mockPort}/v1`,
  };
  async function start(port, env, file) {
    const child = spawn(process.execPath, ["server.js"], {
      cwd: root,
      env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: file || path.join(tmp, `data-${port}.json`), ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.push(child); await waitHealth(port); return child;
  }
  let updateId = 0;
  async function webhook(port, botId, secret, body) {
    const res = await fetch(`http://127.0.0.1:${port}/api/telegram/webhook/${botId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(secret ? { "X-Telegram-Bot-Api-Secret-Token": secret } : {}) },
      body: typeof body === "string" ? body : JSON.stringify({ update_id: ++updateId, ...body }),
    });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text };
  }
  const msg = (chatId, text) => ({ message: { message_id: 1, chat: { id: chatId, type: "private" }, from: { id: chatId, is_bot: false }, text } });

  try {
    let child = await start(3471, baseEnv, dataFile);
    const anon = new Client(3471);
    await anon.req("/api/me");
    let r = await anon.req("/api/telegram-bot", { method: "POST", body: { action: "status" } });
    ok(r.status === 401, "anonymous telegram-bot status is 401 (logged-in only)");

    const a = new Client(3471);
    await a.req("/api/me");
    r = await a.req("/api/auth/register", { method: "POST", body: { email: "a@example.com", password: "correct-horse-99" } });
    ok(r.status === 201, "register A");
    await a.req("/api/memory", { method: "POST", body: { action: "add", title: "Templates shop", text: "I sell job templates from my phone in Algeria" } });
    r = await a.req("/api/telegram-bot", { method: "POST", body: { action: "status" } });
    ok(r.status === 200 && r.json.connected === false && r.json.unlimited === true, "status: not connected, unlimited");
    ok(r.json.publicBaseUrlConfigured === true && r.json.encryptionReady === true, "status: PUBLIC_BASE_URL + encryption ready");

    r = await a.req("/api/telegram-bot", { method: "POST", body: { action: "connect", botToken: "nope", provider: "poe", providerApiKey: PROVIDER_KEY } });
    ok(r.status === 400, "malformed bot token rejected");
    r = await a.req("/api/telegram-bot", { method: "POST", body: { action: "connect", botToken: BOT_TOKEN, provider: "openclaw", providerApiKey: PROVIDER_KEY } });
    ok(r.status === 400, "non-BYOK-list provider rejected for bot");
    r = await a.req("/api/telegram-bot", { method: "POST", body: { action: "connect", botToken: BAD_TOKEN, provider: "poe", providerApiKey: PROVIDER_KEY } });
    ok(r.status === 400 && /getMe/.test(r.json.error), "getMe rejection reported, nothing stored");
    r = await a.req("/api/telegram-bot", { method: "POST", body: { action: "status" } });
    ok(r.json.connected === false, "still not connected after failed connects");

    r = await a.req("/api/telegram-bot", { method: "POST", body: { action: "connect", botToken: BOT_TOKEN, provider: "poe", providerApiKey: PROVIDER_KEY } });
    ok(r.status === 201 && r.json.connected === true && r.json.botUsername === "nexus_test_bot" && r.json.linked === false, "connect succeeds via getMe mock");
    ok(/^\d{6}$/.test(r.json.linkCode), "6-digit link code issued");
    ok(!r.text.includes(BOT_TOKEN) && !r.text.includes(PROVIDER_KEY), "connect response contains no plaintext secrets");
    const linkCode = r.json.linkCode;
    const setHook = telegramCalls.filter((c) => c.method === "setWebhook").at(-1);
    ok(setHook && setHook.token === BOT_TOKEN, "setWebhook called with user bot token");
    const hookMatch = setHook.body.url.match(/^https:\/\/nexus\.example\.com\/api\/telegram\/webhook\/([A-Za-z0-9_-]{16,64})$/);
    ok(Boolean(hookMatch), "webhook URL is PUBLIC_BASE_URL/api/telegram/webhook/<random botId>");
    ok(typeof setHook.body.secret_token === "string" && setHook.body.secret_token.length >= 32, "webhook secret_token set");
    ok(JSON.stringify(setHook.body.allowed_updates) === '["message"]', "allowed_updates message only");
    const botId = hookMatch[1], webhookSecret = setHook.body.secret_token;
    ok(!r.text.includes(webhookSecret) && !r.text.includes(botId), "webhook secret/botId not returned to browser");

    const storeText = () => fs.readFileSync(dataFile, "utf8");
    ok(storeText().includes('"botTokenEnc": "v1.') && storeText().includes('"providerKeyEnc": "v1.'), "token+key stored encrypted (v1 AES-GCM blobs)");
    ok(!storeText().includes(BOT_TOKEN) && !storeText().includes(PROVIDER_KEY) && !storeText().includes(webhookSecret),
      "no plaintext bot token / provider key / webhook secret in store");
    ok(!storeText().includes(`"linkCode": "${linkCode}"`) && storeText().includes('"linkCodeHash"'), "link code stored hashed only");

    r = await a.req("/api/telegram-bot", { method: "POST", body: { action: "status" } });
    ok(r.json.connected === true && r.json.provider === "poe" && !("linkCode" in r.json) && !r.text.includes("v1."),
      "status shows metadata only, no code/secrets/ciphertext");
    r = await a.req("/api/telegram-bot", { method: "POST", body: { action: "connect", botToken: BOT_TOKEN, provider: "poe", providerApiKey: PROVIDER_KEY } });
    ok(r.status === 409, "second connect while connected is 409");

    const b = new Client(3471);
    await b.req("/api/me");
    await b.req("/api/auth/register", { method: "POST", body: { email: "b@example.com", password: "correct-horse-88" } });
    r = await b.req("/api/telegram-bot", { method: "POST", body: { action: "status" } });
    ok(r.json.connected === false, "user B does not see A's bot");
    const hooksBefore = telegramCalls.filter((c) => c.method === "setWebhook").length;
    r = await b.req("/api/telegram-bot", { method: "POST", body: { action: "connect", botToken: BOT_TOKEN, provider: "poe", providerApiKey: PROVIDER_KEY } });
    ok(r.status === 409 && telegramCalls.filter((c) => c.method === "setWebhook").length === hooksBefore,
      "same bot cannot connect to a second account");

    // Webhook secret gate
    let sentBefore = sent.length;
    r = await webhook(3471, botId, "wrong-secret", msg(555, "/start"));
    ok(r.status === 403 && sent.length === sentBefore, "wrong webhook secret rejected, no reply");
    r = await webhook(3471, botId, null, msg(555, "/start"));
    ok(r.status === 403, "missing webhook secret rejected");
    r = await webhook(3471, "unknownbotid123456", webhookSecret, msg(555, "/start"));
    ok(r.status === 403, "unknown botId rejected generically");
    r = await webhook(3471, botId, webhookSecret, { edited_message: { chat: { id: 555, type: "private" }, text: "hi" } });
    ok(r.status === 200 && r.json.ignored === true && sent.length === sentBefore, "non-message update ignored");
    r = await webhook(3471, botId, webhookSecret, { message: { chat: { id: 555, type: "private" }, photo: [] } });
    ok(r.status === 200 && r.json.ignored === true, "non-text message ignored");

    // Linking
    r = await webhook(3471, botId, webhookSecret, msg(555, "/start"));
    ok(r.status === 200 && sent.at(-1).text.includes("/link"), "/start help for unlinked chat");
    const aiBefore = aiCalls.length;
    r = await webhook(3471, botId, webhookSecret, msg(555, "hello bot"));
    ok(sent.at(-1).text.includes("/link") && aiCalls.length === aiBefore, "unlinked chat gets link help, no AI spend");
    const wrongCode = linkCode === "000000" ? "111111" : "000000";
    r = await webhook(3471, botId, webhookSecret, msg(555, `/link ${wrongCode}`));
    ok(/invalid or expired/.test(sent.at(-1).text), "wrong link code rejected");
    r = await webhook(3471, botId, webhookSecret, msg(555, `/link ${linkCode}`));
    ok(sent.at(-1).text.includes("Linked"), "correct link code links the chat");
    r = await a.req("/api/telegram-bot", { method: "POST", body: { action: "status" } });
    ok(r.json.linked === true, "status shows linked");
    r = await webhook(3471, botId, webhookSecret, msg(666, `/link ${linkCode}`));
    ok(/invalid or expired/.test(sent.at(-1).text), "link code is single-use");
    r = await webhook(3471, botId, webhookSecret, msg(666, "hello from stranger"));
    ok(aiCalls.length === aiBefore && sent.at(-1).chat_id === 666, "only linked chat can use the bot");

    // AI reply with stored key + memory + same-language rule
    r = await webhook(3471, botId, webhookSecret, msg(555, "salam, help me sell templates"));
    ok(r.status === 200 && aiCalls.length === aiBefore + 1, "linked message reaches provider mock");
    const ai = aiCalls.at(-1);
    ok(ai.auth === `Bearer ${PROVIDER_KEY}`, "stored provider key decrypted in memory for the call");
    ok(ai.body.model === "assistant", "provider default model used when model blank");
    const sys = ai.body.messages.find((m) => m.role === "system").content;
    const usr = ai.body.messages.find((m) => m.role === "user").content;
    ok(sys.includes("LANGUAGE RULE") && /same language/.test(sys), "same-language rule in system prompt");
    ok(sys.includes("<<<USER_MEMORY>>>") && sys.includes("sell job templates"), "memory note injected for bot reply");
    ok(usr === "salam, help me sell templates", "user message passed through");
    ok(sent.at(-1).chat_id === 555 && sent.at(-1).text.includes("Mock reply"), "reply sent back to linked chat");
    ok(!JSON.stringify(sent.at(-1)).includes(PROVIDER_KEY), "provider key never sent to Telegram chat");

    // /memory toggle
    r = await webhook(3471, botId, webhookSecret, msg(555, "/memory off"));
    ok(sent.at(-1).text.includes("OFF"), "/memory off");
    r = await webhook(3471, botId, webhookSecret, msg(555, "templates again please"));
    ok(!aiCalls.at(-1).body.messages[0].content.includes("USER_MEMORY"), "memory off: no notes injected");
    r = await webhook(3471, botId, webhookSecret, msg(555, "/memory"));
    ok(sent.at(-1).text.includes("OFF"), "/memory shows status");
    r = await webhook(3471, botId, webhookSecret, msg(555, "/memory on"));
    ok(sent.at(-1).text.includes("ON"), "/memory on");

    // Duplicate update + caps
    const dupBody = { update_id: 424242, ...msg(555, "templates duplicate check") };
    const aiCountBeforeDup = aiCalls.length;
    r = await webhook(3471, botId, webhookSecret, dupBody);
    r = await webhook(3471, botId, webhookSecret, dupBody);
    ok(r.json.ignored === true && aiCalls.length === aiCountBeforeDup + 1, "duplicate update_id ignored (no double spend)");
    r = await webhook(3471, botId, webhookSecret, msg(555, "x".repeat(4001)));
    ok(/too long/.test(sent.at(-1).text) && aiCalls.length === aiCountBeforeDup + 1, "over-long message capped, no AI call");
    r = await webhook(3471, botId, webhookSecret, JSON.stringify({ update_id: 999999, pad: "y".repeat(70 * 1024) }));
    ok(r.status === 413, "webhook body cap enforced");

    // New link code relinks a different chat; old chat loses access
    r = await a.req("/api/telegram-bot", { method: "POST", body: { action: "new-link-code" } });
    ok(r.status === 200 && /^\d{6}$/.test(r.json.linkCode), "new link code issued");
    const code2 = r.json.linkCode;
    r = await webhook(3471, botId, webhookSecret, msg(999, `/link ${code2}`));
    ok(sent.at(-1).text.includes("Linked"), "new code relinks another chat");
    const aiBeforeOld = aiCalls.length;
    r = await webhook(3471, botId, webhookSecret, msg(555, "templates from old chat"));
    ok(aiCalls.length === aiBeforeOld, "previously linked chat no longer spends the key");

    // Expired code: backdate in store, restart, code must fail; config and
    // encrypted secrets survive the restart and still decrypt.
    r = await a.req("/api/telegram-bot", { method: "POST", body: { action: "new-link-code" } });
    const code3 = r.json.linkCode;
    child.kill(); await new Promise((res) => setTimeout(res, 300));
    const stored = JSON.parse(fs.readFileSync(dataFile, "utf8"));
    stored.users.find((u) => u.email === "a@example.com").telegramBot.linkCodeExpiresAt = Date.now() - 1000;
    fs.writeFileSync(dataFile, JSON.stringify(stored, null, 2));
    child = await start(3471, baseEnv, dataFile);
    const a2 = new Client(3471);
    await a2.req("/api/me");
    r = await a2.req("/api/auth/login", { method: "POST", body: { email: "a@example.com", password: "correct-horse-99" } });
    ok(r.status === 200, "login after restart");
    r = await a2.req("/api/telegram-bot", { method: "POST", body: { action: "status" } });
    ok(r.json.connected === true && r.json.linked === true, "bot config persists across restart");
    r = await webhook(3471, botId, webhookSecret, msg(111, `/link ${code3}`));
    ok(/invalid or expired/.test(sent.at(-1).text), "expired link code (15m) rejected");
    r = await a2.req("/api/telegram-bot", { method: "POST", body: { action: "new-link-code" } });
    r = await webhook(3471, botId, webhookSecret, msg(555, `/link ${r.json.linkCode}`));
    ok(sent.at(-1).text.includes("Linked"), "fresh code relinks after restart");
    const aiBeforeRestart = aiCalls.length;
    r = await webhook(3471, botId, webhookSecret, msg(555, "templates after restart"));
    ok(aiCalls.length === aiBeforeRestart + 1 && sent.at(-1).text.includes("Mock reply"),
      "encrypted secrets decrypt after restart for replies");

    // Disconnect: deleteWebhook + wipe
    const deletesBefore = telegramCalls.filter((c) => c.method === "deleteWebhook").length;
    r = await a2.req("/api/telegram-bot", { method: "POST", body: { action: "disconnect" } });
    ok(r.status === 200 && r.json.connected === false && r.json.webhookDeleted === true, "disconnect deletes webhook");
    ok(telegramCalls.filter((c) => c.method === "deleteWebhook").length === deletesBefore + 1, "deleteWebhook called on mock");
    ok(!storeText().includes("telegramBot") && !storeText().includes("botTokenEnc") && !storeText().includes("nexus_test_bot"),
      "disconnect wipes stored bot config and secrets");
    r = await webhook(3471, botId, webhookSecret, msg(555, "hello?"));
    ok(r.status === 403, "old webhook rejected after disconnect");
    r = await a2.req("/api/telegram-bot", { method: "POST", body: { action: "disconnect" } });
    ok(r.status === 200 && r.json.connected === false, "disconnect is idempotent");
    r = await a2.req("/api/telegram-bot", { method: "POST", body: { action: "connect", botToken: BOT_TOKEN, provider: "groq", providerApiKey: "groq-user-key-SECRET456", model: "llama-3.3-70b-versatile" } });
    ok(r.status === 201 && r.json.provider === "groq" && r.json.model === "llama-3.3-70b-versatile", "reconnect after wipe with another provider/model");
    ok(!storeText().includes("groq-user-key-SECRET456"), "reconnected key also encrypted only");
    r = await a2.req("/api/telegram-bot", { method: "POST", body: { action: "disconnect" } });
    ok(r.json.connected === false, "final disconnect cleanup");

    // Missing PUBLIC_BASE_URL: clear hint, connect refused, nothing stored
    await start(3472, { ...baseEnv, PUBLIC_BASE_URL: "" });
    const c = new Client(3472);
    await c.req("/api/me");
    await c.req("/api/auth/register", { method: "POST", body: { email: "c@example.com", password: "correct-horse-77" } });
    r = await c.req("/api/telegram-bot", { method: "POST", body: { action: "status" } });
    ok(r.json.publicBaseUrlConfigured === false && /PUBLIC_BASE_URL/.test(r.json.publicBaseUrlHint), "status hints PUBLIC_BASE_URL required");
    const getMeBefore = telegramCalls.filter((x) => x.method === "getMe").length;
    r = await c.req("/api/telegram-bot", { method: "POST", body: { action: "connect", botToken: BOT_TOKEN, provider: "poe", providerApiKey: PROVIDER_KEY } });
    ok(r.status === 503 && /PUBLIC_BASE_URL/.test(r.json.error), "connect without PUBLIC_BASE_URL refused clearly");
    ok(telegramCalls.filter((x) => x.method === "getMe").length === getMeBefore, "no Telegram call when PUBLIC_BASE_URL missing");

    // Production + short SESSION_SECRET: clear error, nothing stored
    await start(3473, { ...baseEnv, NODE_ENV: "production", SESSION_SECRET: "too-short" });
    const d = new Client(3473);
    await d.req("/api/me");
    await d.req("/api/auth/register", { method: "POST", body: { email: "d@example.com", password: "correct-horse-66" } });
    r = await d.req("/api/telegram-bot", { method: "POST", body: { action: "status" } });
    ok(r.json.encryptionReady === false && /at least 32/.test(r.json.encryptionHint), "prod short SESSION_SECRET hinted in status");
    r = await d.req("/api/telegram-bot", { method: "POST", body: { action: "connect", botToken: BOT_TOKEN, provider: "poe", providerApiKey: PROVIDER_KEY } });
    ok(r.status === 503 && /SESSION_SECRET must be at least 32/.test(r.json.error), "prod short SESSION_SECRET blocks connect clearly");
    ok(telegramCalls.filter((x) => x.method === "getMe").length === getMeBefore, "no Telegram call when encryption not ready");

    console.log(passed + " assertions passed");
  } finally {
    children.forEach((ch) => ch.kill());
    mock.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
