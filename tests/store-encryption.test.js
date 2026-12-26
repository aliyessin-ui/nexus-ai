"use strict";
// Store encryption at rest: the whole store payload (JSON file and
// SQLite row) is an AES-256-GCM envelope keyed by HKDF-SHA256 from
// SESSION_SECRET (info "sahbi-store-v1"). Plaintext stores migrate on
// load, SESSION_SECRET_OLD decrypts for rotation and the store
// re-encrypts under the current secret, and tampering / wrong or
// missing secret fails closed without losing or overwriting data.
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const {
  makeStoreKeyring, encryptStorePayload, decryptStorePayload,
  isEncryptedStorePayload, resolveStoreCrypto, StoreDecryptError,
} = require("../lib/store-crypto");
const { createJsonStore } = require("../lib/store");

let passed = 0;
function ok(name, fn) { fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }
function throwsDecrypt(fn, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  ok(name, () => assert.ok(err instanceof StoreDecryptError, `expected StoreDecryptError, got ${err}`));
}

const OLD_SECRET = "old-store-secret-at-least-32-chars-long!!";
const NEW_SECRET = "new-store-secret-at-least-32-chars-long!!";
const EMAIL = "person@example.com";
const NOTE = "private-memory-note-xyz";
function sampleStore() {
  return {
    schemaVersion: 1,
    users: [{ id: "u1", email: EMAIL, memory: { notes: [{ text: NOTE }] }, schedules: [{ title: "secret-task-title" }] }],
    sessions: [], demoUsage: {},
  };
}
function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-store-enc-")); }

// --- Envelope unit tests -------------------------------------------------
const newRing = makeStoreKeyring(NEW_SECRET, null);
const oldRing = makeStoreKeyring(OLD_SECRET, null);
const rotating = makeStoreKeyring(NEW_SECRET, OLD_SECRET);
const envelope = encryptStorePayload(newRing, JSON.stringify(sampleStore()));
ok("envelope format is sahbi-store:v1:<kid>:iv:tag:ct", () => {
  const parts = envelope.split(":");
  assert.strictEqual(parts.length, 6);
  assert.strictEqual(parts[0], "sahbi-store");
  assert.strictEqual(parts[1], "v1");
  assert.strictEqual(parts[2], newRing.current.kid);
  assert.ok(/^[A-Za-z0-9_-]{16}$/.test(parts[2]));
  assert.strictEqual(Buffer.from(parts[3], "base64url").length, 12);
  assert.strictEqual(Buffer.from(parts[4], "base64url").length, 16);
  assert.ok(isEncryptedStorePayload(envelope));
  assert.ok(!isEncryptedStorePayload(JSON.stringify(sampleStore())));
});
ok("envelope leaks no plaintext and no secret", () => {
  assert.ok(!envelope.includes(EMAIL) && !envelope.includes(NOTE) && !envelope.includes(NEW_SECRET));
});
ok("roundtrip decrypts to the original payload", () => {
  const { plaintext, needsReencrypt } = decryptStorePayload(newRing, envelope);
  assert.strictEqual(JSON.parse(plaintext).users[0].email, EMAIL);
  assert.strictEqual(needsReencrypt, false);
});
ok("random IV: same payload encrypts differently every save", () => {
  assert.notStrictEqual(encryptStorePayload(newRing, "same"), encryptStorePayload(newRing, "same"));
});
ok("old-key envelope decrypts via SESSION_SECRET_OLD and flags re-encrypt", () => {
  const oldEnvelope = encryptStorePayload(oldRing, "payload");
  const { plaintext, needsReencrypt } = decryptStorePayload(rotating, oldEnvelope);
  assert.strictEqual(plaintext, "payload");
  assert.strictEqual(needsReencrypt, true);
});
throwsDecrypt(() => decryptStorePayload(newRing, encryptStorePayload(oldRing, "x")), "old-key envelope fails without SESSION_SECRET_OLD (unknown kid)");
throwsDecrypt(() => decryptStorePayload(null, envelope), "encrypted payload with no secret fails closed");
const flip = (s) => (s[0] === "A" ? "B" : "A") + s.slice(1);
const ep = envelope.split(":");
throwsDecrypt(() => decryptStorePayload(newRing, [...ep.slice(0, 5), flip(ep[5])].join(":")), "tampered ciphertext fails closed");
throwsDecrypt(() => decryptStorePayload(newRing, [...ep.slice(0, 4), flip(ep[4]), ep[5]].join(":")), "tampered tag fails closed");
throwsDecrypt(() => decryptStorePayload(rotating, ["sahbi-store", "v1", oldRing.current.kid, ep[3], ep[4], ep[5]].join(":"), ), "swapped kid fails (kid bound in AAD)");
throwsDecrypt(() => decryptStorePayload(newRing, "sahbi-store:v1:short:aa:bb:cc"), "malformed envelope fails closed");

// --- resolveStoreCrypto policy -------------------------------------------
ok("production without a secret refuses to run plaintext", () => {
  assert.throws(() => resolveStoreCrypto({ secret: "", oldSecret: "", production: true }), /required in production/);
  assert.throws(() => resolveStoreCrypto({ secret: "too-short", oldSecret: "", production: true }), /required in production/);
});
ok("development without a secret stays plaintext with a warning", () => {
  const r = resolveStoreCrypto({ secret: "", oldSecret: "", production: false });
  assert.strictEqual(r.encrypted, false);
  assert.strictEqual(r.keyring, null);
  assert.ok(/PLAINTEXT/.test(r.warning));
});
ok("production with a >=32-char secret encrypts; short old secret ignored", () => {
  const r = resolveStoreCrypto({ secret: NEW_SECRET, oldSecret: "short", production: true });
  assert.strictEqual(r.encrypted, true);
  assert.strictEqual(r.keyring.entries.length, 1);
});

// --- JSON adapter ---------------------------------------------------------
{
  const dir = tmpDir();
  const dataFile = path.join(dir, "store.json");
  const fallbackFile = path.join(dir, "fallback.json");
  fs.writeFileSync(dataFile, JSON.stringify(sampleStore()));
  fs.writeFileSync(`${dataFile}.bak`, JSON.stringify(sampleStore()));
  fs.writeFileSync(fallbackFile, JSON.stringify(sampleStore()));
  const store = createJsonStore({ dataFile, fallbackFile, keyring: newRing });
  ok("JSON: plaintext store loads and migrates to encrypted on load", () => {
    assert.strictEqual(store.load().users[0].email, EMAIL);
    const raw = fs.readFileSync(dataFile, "utf8");
    assert.ok(isEncryptedStorePayload(raw), "primary file is an envelope after load");
    assert.ok(!raw.includes(EMAIL) && !raw.includes(NOTE), "no plaintext user data at rest");
  });
  ok("JSON: plaintext .bak overwritten encrypted, plaintext fallback removed", () => {
    const bak = fs.readFileSync(`${dataFile}.bak`, "utf8");
    assert.ok(isEncryptedStorePayload(bak) && !bak.includes(EMAIL));
    assert.ok(!fs.existsSync(fallbackFile), "stale plaintext fallback deleted");
  });
  ok("JSON: status reports encrypted", () => assert.strictEqual(store.status().encrypted, true));
  ok("JSON: pre-existing plaintext quarantine copy encrypted in place", () => {
    const dir2 = tmpDir();
    const df = path.join(dir2, "store.json");
    fs.writeFileSync(df, encryptStorePayload(newRing, JSON.stringify(sampleStore())));
    fs.writeFileSync(`${df}.corrupt-2026-01-01`, JSON.stringify(sampleStore()));
    createJsonStore({ dataFile: df, fallbackFile: path.join(dir2, "fb.json"), keyring: newRing }).load();
    const q = fs.readFileSync(`${df}.corrupt-2026-01-01`, "utf8");
    assert.ok(isEncryptedStorePayload(q) && !q.includes(EMAIL));
    fs.rmSync(dir2, { recursive: true, force: true });
  });
  store.load().users.push({ id: "u2", email: "second@example.com" });
  store.save();
  ok("JSON: encrypted roundtrip across restart (new adapter instance)", () => {
    const again = createJsonStore({ dataFile, fallbackFile, keyring: newRing });
    assert.strictEqual(again.load().users.length, 2);
    const bak = fs.readFileSync(`${dataFile}.bak`, "utf8");
    assert.ok(isEncryptedStorePayload(bak) && !bak.includes(EMAIL), ".bak rotation stays encrypted");
  });
  fs.rmSync(dir, { recursive: true, force: true });
}
{
  // Tamper: fail closed, file untouched, no quarantine-and-empty.
  const dir = tmpDir();
  const dataFile = path.join(dir, "store.json");
  const fallbackFile = path.join(dir, "fallback.json");
  const good = encryptStorePayload(newRing, JSON.stringify(sampleStore()));
  const parts = good.split(":");
  const tampered = [...parts.slice(0, 5), flip(parts[5])].join(":");
  fs.writeFileSync(dataFile, tampered);
  const store = createJsonStore({ dataFile, fallbackFile, keyring: newRing });
  throwsDecrypt(() => store.load(), "JSON: tampered store fails closed on load");
  ok("JSON: tampered file left byte-identical, no quarantine/empty store written", () => {
    assert.strictEqual(fs.readFileSync(dataFile, "utf8"), tampered);
    assert.ok(!fs.readdirSync(dir).some((f) => f.includes(".corrupt-")));
  });
  // Wrong secret, then recovery with the right secret: data intact.
  fs.writeFileSync(dataFile, good);
  const wrong = createJsonStore({ dataFile, fallbackFile, keyring: oldRing });
  throwsDecrypt(() => wrong.load(), "JSON: wrong SESSION_SECRET fails closed");
  ok("JSON: data intact after wrong-secret attempt (right secret loads it)", () => {
    const right = createJsonStore({ dataFile, fallbackFile, keyring: newRing });
    assert.strictEqual(right.load().users[0].email, EMAIL);
  });
  const noKey = createJsonStore({ dataFile, fallbackFile, keyring: null });
  throwsDecrypt(() => noKey.load(), "JSON: encrypted store with no secret fails closed (dev downgrade refused)");
  fs.rmSync(dir, { recursive: true, force: true });
}
{
  // Rotation: old-key store loads with SESSION_SECRET_OLD, re-encrypts
  // under the new secret immediately, then works without the old secret.
  const dir = tmpDir();
  const dataFile = path.join(dir, "store.json");
  const fallbackFile = path.join(dir, "fallback.json");
  fs.writeFileSync(dataFile, encryptStorePayload(oldRing, JSON.stringify(sampleStore())));
  const store = createJsonStore({ dataFile, fallbackFile, keyring: rotating });
  ok("JSON: old-key store loads during rotation and re-encrypts to new kid", () => {
    assert.strictEqual(store.load().users[0].email, EMAIL);
    assert.ok(fs.readFileSync(dataFile, "utf8").startsWith(`sahbi-store:v1:${newRing.current.kid}:`));
  });
  ok("JSON: re-encrypted store loads after SESSION_SECRET_OLD removal", () => {
    const again = createJsonStore({ dataFile, fallbackFile, keyring: newRing });
    assert.strictEqual(again.load().users[0].email, EMAIL);
  });
  fs.rmSync(dir, { recursive: true, force: true });
}
{
  // Dev plaintext mode still works end to end.
  const dir = tmpDir();
  const dataFile = path.join(dir, "store.json");
  const store = createJsonStore({ dataFile, fallbackFile: path.join(dir, "fb.json"), keyring: null });
  store.load().users.push({ id: "u1", email: EMAIL });
  store.save();
  ok("JSON: no-keyring dev mode writes readable plaintext (warned at boot)", () => {
    assert.strictEqual(JSON.parse(fs.readFileSync(dataFile, "utf8")).users[0].email, EMAIL);
    assert.strictEqual(store.status().encrypted, false);
  });
  fs.rmSync(dir, { recursive: true, force: true });
}

// --- SQLite adapter -------------------------------------------------------
let sqliteAvailable = true;
try { require("node:sqlite"); } catch { sqliteAvailable = false; }
if (!sqliteAvailable) {
  console.log("skip - node:sqlite unavailable (Node < 22)");
} else {
  const { createSqliteStore } = require("../lib/sqlite-store");
  const { DatabaseSync } = require("node:sqlite");
  const readRow = (dbFile) => {
    const db = new DatabaseSync(dbFile, { readOnly: true });
    try { return db.prepare("SELECT state FROM sahbi_state WHERE id=1").get().state; } finally { db.close(); }
  };
  {
    // Plaintext JSON migration source -> encrypted row + scrubbed JSON.
    const dir = tmpDir();
    const jsonFile = path.join(dir, "store.json");
    const dbFile = path.join(dir, "store.db");
    fs.writeFileSync(jsonFile, JSON.stringify(sampleStore()));
    fs.writeFileSync(`${jsonFile}.bak`, JSON.stringify(sampleStore()));
    const store = createSqliteStore({ dataFile: dbFile, jsonFile, keyring: newRing });
    ok("SQLite: plaintext JSON migrates into an encrypted row", () => {
      assert.strictEqual(store.load().users[0].email, EMAIL);
      const row = readRow(dbFile);
      assert.ok(isEncryptedStorePayload(row) && !row.includes(EMAIL) && !row.includes(NOTE));
      assert.strictEqual(store.status().encrypted, true);
    });
    ok("SQLite: JSON migration source and .bak overwritten encrypted", () => {
      for (const f of [jsonFile, `${jsonFile}.bak`]) {
        const raw = fs.readFileSync(f, "utf8");
        assert.ok(isEncryptedStorePayload(raw) && !raw.includes(EMAIL), f);
      }
    });
    store.load().users.push({ id: "u2", email: "second@example.com" });
    store.save();
    ok("SQLite: encrypted roundtrip across restart", () => {
      const again = createSqliteStore({ dataFile: dbFile, jsonFile: null, keyring: newRing });
      assert.strictEqual(again.load().users.length, 2);
    });
    ok("SQLite: no plaintext user data anywhere in db/wal files", () => {
      for (const f of fs.readdirSync(dir)) {
        const bytes = fs.readFileSync(path.join(dir, f));
        assert.ok(!bytes.includes(Buffer.from(EMAIL)) && !bytes.includes(Buffer.from(NOTE)), f);
      }
    });
    fs.rmSync(dir, { recursive: true, force: true });
  }
  {
    // Legacy plaintext row migrates; WAL/db purged of plaintext.
    const dir = tmpDir();
    const dbFile = path.join(dir, "store.db");
    const plain = createSqliteStore({ dataFile: dbFile, jsonFile: null, keyring: null });
    plain.load().users.push({ id: "u1", email: EMAIL, memory: { notes: [{ text: NOTE }] } });
    plain.save();
    assert.ok(readRow(dbFile).includes(EMAIL), "seeded plaintext row");
    const store = createSqliteStore({ dataFile: dbFile, jsonFile: null, keyring: newRing });
    ok("SQLite: plaintext row loads and migrates to encrypted", () => {
      assert.strictEqual(store.load().users[0].email, EMAIL);
      const row = readRow(dbFile);
      assert.ok(isEncryptedStorePayload(row) && !row.includes(EMAIL));
    });
    ok("SQLite: plaintext purged from db/wal bytes after migration", () => {
      for (const f of fs.readdirSync(dir)) {
        const bytes = fs.readFileSync(path.join(dir, f));
        assert.ok(!bytes.includes(Buffer.from(EMAIL)) && !bytes.includes(Buffer.from(NOTE)), f);
      }
    });
    fs.rmSync(dir, { recursive: true, force: true });
  }
  {
    // Tamper + rotation on the row.
    const dir = tmpDir();
    const dbFile = path.join(dir, "store.db");
    const seed = createSqliteStore({ dataFile: dbFile, jsonFile: null, keyring: oldRing });
    seed.load().users.push({ id: "u1", email: EMAIL });
    seed.save();
    const rotatingStore = createSqliteStore({ dataFile: dbFile, jsonFile: null, keyring: rotating });
    ok("SQLite: old-key row loads during rotation and re-encrypts to new kid", () => {
      assert.strictEqual(rotatingStore.load().users[0].email, EMAIL);
      assert.ok(readRow(dbFile).startsWith(`sahbi-store:v1:${newRing.current.kid}:`));
    });
    const wrong = createSqliteStore({ dataFile: dbFile, jsonFile: null, keyring: oldRing });
    throwsDecrypt(() => wrong.load(), "SQLite: wrong SESSION_SECRET fails closed");
    // Tamper with the row directly.
    const db = new DatabaseSync(dbFile);
    const row = db.prepare("SELECT state FROM sahbi_state WHERE id=1").get().state;
    const parts = row.split(":");
    const tampered = [...parts.slice(0, 5), flip(parts[5])].join(":");
    db.prepare("UPDATE sahbi_state SET state=? WHERE id=1").run(tampered);
    db.close();
    const tamperedStore = createSqliteStore({ dataFile: dbFile, jsonFile: null, keyring: newRing });
    throwsDecrypt(() => tamperedStore.load(), "SQLite: tampered row fails closed");
    ok("SQLite: tampered row left untouched (no empty store written over it)", () => {
      assert.strictEqual(readRow(dbFile), tampered);
    });
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// --- Server integration ---------------------------------------------------
function passwordHash(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$8$1$${salt.toString("base64")}$${hash.toString("base64")}`;
}
async function waitHealth(port, child) {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error(`server exited early (${child.exitCode})`);
    try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) return r.json(); } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start");
}
class Client {
  constructor(port) { this.base = `http://127.0.0.1:${port}`; this.cookies = {}; this.csrf = ""; }
  async req(p, body) {
    const h = { "Content-Type": "application/json" };
    if (Object.keys(this.cookies).length) h.Cookie = Object.entries(this.cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; ");
    if (this.csrf) h["X-CSRF-Token"] = this.csrf;
    const res = await fetch(this.base + p, { method: body === undefined ? "GET" : "POST", headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const line of (res.headers.getSetCookie ? res.headers.getSetCookie() : [])) {
      const [pair] = line.split(";"); const i = pair.indexOf("=");
      const k = pair.slice(0, i), v = decodeURIComponent(pair.slice(i + 1));
      if (v) this.cookies[k] = v; else delete this.cookies[k];
    }
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
    if (json && json.csrfToken) this.csrf = json.csrfToken;
    return { status: res.status, json, text };
  }
}
async function main() {
  const dir = tmpDir();
  const port = 3493;
  const dataFile = path.join(dir, "data.json");
  const user = {
    id: "u-enc", email: EMAIL, passwordHash: passwordHash("correct-horse-123"),
    plan: "free", subscriptionStatus: "none", currentPeriodEnd: null, createdAt: new Date().toISOString(),
    emailVerified: true, usage: {}, memory: { enabled: true, notes: [{ text: NOTE }] },
    workflows: [], schedules: [], scheduleInbox: [],
  };
  // Seed a legacy PLAINTEXT store, as production has today.
  fs.writeFileSync(dataFile, JSON.stringify({ schemaVersion: 1, users: [user], sessions: [], demoUsage: {}, webhookEvents: [] }));
  const start = (extraEnv) => spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: dataFile, SESSION_SECRET: NEW_SECRET, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let child = start({});
  try {
    const health = await waitHealth(port, child);
    ok("server: health reports encrypted store", () => assert.strictEqual(health.store.encrypted, true));
    const raw = fs.readFileSync(dataFile, "utf8");
    ok("server: plaintext store migrated to envelope at boot, no user data readable", () => {
      assert.ok(isEncryptedStorePayload(raw));
      assert.ok(!raw.includes(EMAIL) && !raw.includes(NOTE));
    });
    const c = new Client(port); await c.req("/api/me");
    const login = await c.req("/api/auth/login", { email: EMAIL, password: "correct-horse-123" });
    ok("server: existing account still logs in after migration", () => assert.strictEqual(login.status, 200));
    const exp = await c.req("/api/account", { action: "export" });
    ok("server: account export stays user-readable JSON (not an envelope)", () => {
      assert.strictEqual(exp.status, 200);
      assert.strictEqual(exp.json.account.email, EMAIL);
    });
  } finally { child.kill("SIGKILL"); }
  await new Promise((r) => setTimeout(r, 300));

  // Restart persistence with the same secret.
  child = start({});
  try {
    await waitHealth(port, child);
    const c = new Client(port); await c.req("/api/me");
    const login = await c.req("/api/auth/login", { email: EMAIL, password: "correct-horse-123" });
    ok("server: restart with same secret keeps accounts (encrypted persistence)", () => assert.strictEqual(login.status, 200));
  } finally { child.kill("SIGKILL"); }
  await new Promise((r) => setTimeout(r, 300));

  // Wrong secret: server must fail closed (exit), never serve an empty store.
  const before = fs.readFileSync(dataFile, "utf8");
  child = start({ SESSION_SECRET: OLD_SECRET });
  let stderr = "";
  child.stderr.on("data", (d) => { stderr += d; });
  const exitCode = await new Promise((resolve) => {
    const t = setTimeout(() => { child.kill("SIGKILL"); resolve("timeout"); }, 8000);
    child.on("exit", (code) => { clearTimeout(t); resolve(code); });
  });
  ok("server: wrong SESSION_SECRET exits fail-closed instead of starting empty", () => {
    assert.strictEqual(exitCode, 1);
    assert.ok(/different SESSION_SECRET|decryption failed/.test(stderr), stderr);
  });
  ok("server: encrypted store untouched by wrong-secret boot", () => {
    assert.strictEqual(fs.readFileSync(dataFile, "utf8"), before);
  });

  // Production without a secret refuses to start.
  child = spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { PATH: process.env.PATH || "", NODE_ENV: "production", PORT: String(port), DATA_FILE: path.join(dir, "prod.json") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  stderr = "";
  child.stderr.on("data", (d) => { stderr += d; });
  const prodExit = await new Promise((resolve) => {
    const t = setTimeout(() => { child.kill("SIGKILL"); resolve("timeout"); }, 8000);
    child.on("exit", (code) => { clearTimeout(t); resolve(code); });
  });
  ok("server: production without SESSION_SECRET refuses to start", () => {
    assert.strictEqual(prodExit, 1);
    assert.ok(/required in production/.test(stderr), stderr);
  });

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\nstore-encryption: ${passed} assertions passed`);
}
main().catch((err) => { console.error(err); process.exit(1); });
