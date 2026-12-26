"use strict";
// SQLite store adapter (node:sqlite, Node >= 22): same load/save/status
// interface as the JSON adapter. Whole-state row in a transactional
// database with WAL; migrates an existing JSON store on first boot.
// Enable with STORE_ADAPTER=sqlite. Single-instance still, but durable
// and atomic without whole-file rewrites.
//
// Encryption at rest: when a store keyring is supplied (derived from
// SESSION_SECRET, see lib/store-crypto.js), the state column holds an
// AES-256-GCM envelope, never plaintext JSON. A legacy plaintext row
// (or plaintext JSON migration source) is migrated on load: re-saved
// encrypted, the JSON source/.bak overwritten encrypted, and the WAL
// checkpointed + database vacuumed so plaintext pages do not linger
// in the .db/-wal files. An envelope that cannot be decrypted
// (tamper / wrong or missing secret) fails closed: load() throws and
// the row is left untouched — never start empty over existing data.
const fs = require("node:fs");
const path = require("node:path");
const { isEncryptedStorePayload, encryptStorePayload, decryptStorePayload, StoreDecryptError } = require("./store-crypto");
function createSqliteStore({ dataFile, jsonFile, extraArrayFields = [], keyring = null }) {
  const { DatabaseSync } = require("node:sqlite");
  fs.mkdirSync(path.dirname(dataFile), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(dataFile);
  db.exec("PRAGMA busy_timeout=5000;");
  db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;");
  try{const legacyTable="nex"+"us_state";const has=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(legacyTable);db.exec("CREATE TABLE IF NOT EXISTS sahbi_state (id INTEGER PRIMARY KEY CHECK (id=1), state TEXT NOT NULL, updated_at TEXT NOT NULL)");if(has)db.exec("INSERT OR IGNORE INTO sahbi_state SELECT * FROM "+legacyTable);}catch{}
  db.exec("CREATE TABLE IF NOT EXISTS sahbi_state (id INTEGER PRIMARY KEY CHECK (id=1), state TEXT NOT NULL, updated_at TEXT NOT NULL)");
  db.exec("CREATE TABLE IF NOT EXISTS mcp_approvals (approval_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, expires_at INTEGER NOT NULL)");
  db.exec("CREATE TABLE IF NOT EXISTS rate_limits (bucket_id TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)");
  db.exec("CREATE INDEX IF NOT EXISTS rate_limits_reset_at ON rate_limits(reset_at)");
  let cache = null;
  function emptyStore() {
    const store = { schemaVersion: 1, users: [], sessions: [], demoUsage: {} };
    for (const f of extraArrayFields) store[f] = [];
    return store;
  }
  function normalize(parsed) {
    const store = emptyStore();
    if (!parsed || typeof parsed !== "object") return store;
    store.users = Array.isArray(parsed.users) ? parsed.users : [];
    store.sessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
    store.demoUsage = parsed.demoUsage && typeof parsed.demoUsage === "object" && !Array.isArray(parsed.demoUsage) ? parsed.demoUsage : {};
    for (const f of extraArrayFields) store[f] = Array.isArray(parsed[f]) ? parsed[f] : [];
    return store;
  }
  function prune(store) {
    const now = Date.now();
    store.sessions = store.sessions.filter((x) => x && x.expiresAt > now);
    const cutoff = now - 2 * 24 * 60 * 60 * 1000;
    for (const day of Object.keys(store.demoUsage)) {
      const t = Date.parse(day);
      if (!Number.isFinite(t) || t < cutoff) delete store.demoUsage[day];
    }
    return store;
  }
  // Parse a raw payload (SQLite row or JSON file). Throws
  // StoreDecryptError for an undecryptable envelope (fail closed).
  function parsePayload(raw) {
    if (isEncryptedStorePayload(raw)) {
      const { plaintext, needsReencrypt } = decryptStorePayload(keyring, raw);
      return { store: normalize(JSON.parse(plaintext)), plaintext: false, needsReencrypt };
    }
    return { store: normalize(JSON.parse(raw)), plaintext: true, needsReencrypt: false };
  }
  function serialize(store) {
    const json = JSON.stringify(store);
    return keyring ? encryptStorePayload(keyring, json) : json;
  }
  // After a plaintext -> encrypted (or old-key -> current-key) migration,
  // purge plaintext pages from the WAL and the database file itself.
  function purgePlaintextPages() {
    try { db.exec("PRAGMA wal_checkpoint(TRUNCATE);"); } catch {}
    try { db.exec("VACUUM;"); } catch {}
    try { db.exec("PRAGMA wal_checkpoint(TRUNCATE);"); } catch {}
  }
  // Overwrite plaintext/old-key JSON migration sources with encrypted
  // copies so user data is not left readable next to the database.
  function scrubJsonCopies(store) {
    if (!keyring) return;
    // Pre-encryption quarantine copies of the JSON store may still hold
    // plaintext user data: encrypt their raw contents in place.
    if (jsonFile) {
      try {
        const dir = path.dirname(jsonFile);
        const prefix = `${path.basename(jsonFile)}.corrupt-`;
        for (const name of fs.readdirSync(dir)) {
          if (!name.startsWith(prefix)) continue;
          const file = path.join(dir, name);
          try {
            const raw = fs.readFileSync(file, "utf8");
            if (!isEncryptedStorePayload(raw)) fs.writeFileSync(file, encryptStorePayload(keyring, raw), { mode: 0o600 });
          } catch {}
        }
      } catch {}
    }
    for (const file of [jsonFile, jsonFile ? `${jsonFile}.bak` : null]) {
      if (!file) continue;
      try {
        const raw = fs.readFileSync(file, "utf8");
        if (!isEncryptedStorePayload(raw) || decryptStorePayload(keyring, raw).needsReencrypt) {
          const tmp = `${file}.tmp-${process.pid}`;
          const fd = fs.openSync(tmp, "w", 0o600);
          try { fs.writeFileSync(fd, encryptStorePayload(keyring, JSON.stringify(store, null, 2))); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
          fs.renameSync(tmp, file);
          console.error(`Store: overwrote plaintext/old-key JSON copy at ${file} with an encrypted one`);
        }
      } catch (err) {
        if (err instanceof StoreDecryptError) {
          // Undecryptable stale JSON copy next to a readable database:
          // replace it with an encrypted copy of the current store.
          try { fs.writeFileSync(file, encryptStorePayload(keyring, JSON.stringify(store, null, 2)), { mode: 0o600 }); } catch {}
        }
        // Missing/unreadable copy: nothing to scrub.
      }
    }
  }
  function load() {
    if (cache) return cache;
    const row = db.prepare("SELECT state FROM sahbi_state WHERE id=1").get();
    if (row) {
      // Decrypt failure throws (fail closed): the row is left exactly
      // as it is and no empty store is started over existing accounts.
      const parsed = parsePayload(row.state);
      cache = prune(parsed.store);
      if (keyring && (parsed.plaintext || parsed.needsReencrypt)) {
        console.error(parsed.plaintext
          ? "Store: migrating plaintext SQLite store to encrypted-at-rest"
          : "Store: re-encrypting SQLite store under the current SESSION_SECRET");
        save();
        purgePlaintextPages();
      }
      scrubJsonCopies(cache);
      return cache;
    }
    // First boot: migrate existing JSON store if present. An encrypted
    // JSON store that cannot be decrypted fails closed too — it is
    // existing account data, not an empty database.
    let migrated = null;
    for (const file of [jsonFile, jsonFile ? `${jsonFile}.bak` : null]) {
      if (!file) continue;
      let raw;
      try { raw = fs.readFileSync(file, "utf8"); } catch { continue; }
      try { migrated = parsePayload(raw).store; break; }
      catch (err) { if (err instanceof StoreDecryptError) throw err; }
    }
    cache = prune(migrated || emptyStore());
    save();
    if (migrated) {
      console.error("Store: migrated JSON store into SQLite");
      if (keyring) purgePlaintextPages();
    }
    scrubJsonCopies(cache);
    return cache;
  }
  function save() {
    if (!cache) load();
    db.prepare("INSERT INTO sahbi_state (id, state, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET state=excluded.state, updated_at=excluded.updated_at")
      .run(serialize(cache), new Date().toISOString());
  }
  function status() {
    let writable = false;
    try { db.prepare("SELECT 1").get(); writable = true; } catch {}
    return { writable, fallback: false, adapter: "sqlite", encrypted: Boolean(keyring) };
  }
  function issueMcpApproval(approvalId, fingerprint, expiresAt) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("DELETE FROM mcp_approvals WHERE expires_at <= ?").run(Date.now());
      const count = db.prepare("SELECT COUNT(*) AS count FROM mcp_approvals").get().count;
      if (count >= 1000) {
        db.prepare("DELETE FROM mcp_approvals WHERE approval_id IN (SELECT approval_id FROM mcp_approvals ORDER BY expires_at ASC LIMIT ?)")
          .run(count - 999);
      }
      db.prepare("INSERT INTO mcp_approvals (approval_id, fingerprint, expires_at) VALUES (?, ?, ?)")
        .run(approvalId, fingerprint, expiresAt);
      db.exec("COMMIT");
    } catch (err) {
      try { db.exec("ROLLBACK"); } catch {}
      throw err;
    }
  }
  function consumeMcpApproval(approvalId) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const row = db.prepare("SELECT fingerprint, expires_at FROM mcp_approvals WHERE approval_id = ?")
        .get(approvalId);
      db.prepare("DELETE FROM mcp_approvals WHERE approval_id = ?").run(approvalId);
      db.exec("COMMIT");
      return row ? { fingerprint: row.fingerprint, expiresAt: row.expires_at } : null;
    } catch (err) {
      try { db.exec("ROLLBACK"); } catch {}
      throw err;
    }
  }
  // Shared fixed-window rate-limit bucket (issue #55): one bounded row
  // upsert per hit in an IMMEDIATE transaction, so instances sharing
  // this database count together. Semantics match lib/rate-limit.js.
  function rateLimitHit(bucketId, limit, windowMs, now = Date.now()) {
    db.exec("BEGIN IMMEDIATE");
    try {
      // Expiry cleanup, bounded like mcp_approvals.
      db.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").run(now);
      const row = db.prepare("SELECT count, reset_at FROM rate_limits WHERE bucket_id = ?").get(bucketId);
      let count, resetAt;
      if (!row) {
        const total = db.prepare("SELECT COUNT(*) AS count FROM rate_limits").get().count;
        if (total >= 20000) {
          db.prepare("DELETE FROM rate_limits WHERE bucket_id IN (SELECT bucket_id FROM rate_limits ORDER BY reset_at ASC LIMIT ?)")
            .run(total - 19999);
        }
        count = 1; resetAt = now + windowMs;
        db.prepare("INSERT INTO rate_limits (bucket_id, count, reset_at) VALUES (?, ?, ?)")
          .run(bucketId, count, resetAt);
      } else {
        count = row.count + 1; resetAt = row.reset_at;
        db.prepare("UPDATE rate_limits SET count = ? WHERE bucket_id = ?").run(count, bucketId);
      }
      db.exec("COMMIT");
      return count <= limit ? 0 : Math.max(1, Math.ceil((resetAt - now) / 1000));
    } catch (err) {
      try { db.exec("ROLLBACK"); } catch {}
      throw err;
    }
  }
  return { load, save, status, issueMcpApproval, consumeMcpApproval, rateLimitHit };
}
module.exports = { createSqliteStore };
