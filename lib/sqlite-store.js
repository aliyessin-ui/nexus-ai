"use strict";
// SQLite store adapter (node:sqlite, Node >= 22): same load/save/status
// interface as the JSON adapter. Whole-state row in a transactional
// database with WAL; migrates an existing JSON store on first boot.
// Enable with STORE_ADAPTER=sqlite. Single-instance still, but durable
// and atomic without whole-file rewrites.
const fs = require("node:fs");
const path = require("node:path");
function createSqliteStore({ dataFile, jsonFile, extraArrayFields = [] }) {
  const { DatabaseSync } = require("node:sqlite");
  fs.mkdirSync(path.dirname(dataFile), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(dataFile);
  db.exec("PRAGMA busy_timeout=5000;");
  db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;");
  try{const legacyTable="nex"+"us_state";const has=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(legacyTable);db.exec("CREATE TABLE IF NOT EXISTS sahbi_state (id INTEGER PRIMARY KEY CHECK (id=1), state TEXT NOT NULL, updated_at TEXT NOT NULL)");if(has)db.exec("INSERT OR IGNORE INTO sahbi_state SELECT * FROM "+legacyTable);}catch{}
  db.exec("CREATE TABLE IF NOT EXISTS sahbi_state (id INTEGER PRIMARY KEY CHECK (id=1), state TEXT NOT NULL, updated_at TEXT NOT NULL)");
  db.exec("CREATE TABLE IF NOT EXISTS mcp_approvals (approval_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, expires_at INTEGER NOT NULL)");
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
  function load() {
    if (cache) return cache;
    const row = db.prepare("SELECT state FROM sahbi_state WHERE id=1").get();
    if (row) { cache = prune(normalize(JSON.parse(row.state))); return cache; }
    // First boot: migrate existing JSON store if present.
    let migrated = null;
    for (const file of [jsonFile, jsonFile ? `${jsonFile}.bak` : null]) {
      if (!file) continue;
      try { migrated = normalize(JSON.parse(fs.readFileSync(file, "utf8"))); break; } catch {}
    }
    cache = prune(migrated || emptyStore());
    save();
    if (migrated) console.error("Store: migrated JSON store into SQLite");
    return cache;
  }
  function save() {
    if (!cache) load();
    db.prepare("INSERT INTO sahbi_state (id, state, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET state=excluded.state, updated_at=excluded.updated_at")
      .run(JSON.stringify(cache), new Date().toISOString());
  }
  function status() {
    let writable = false;
    try { db.prepare("SELECT 1").get(); writable = true; } catch {}
    return { writable, fallback: false, adapter: "sqlite" };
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
  return { load, save, status, issueMcpApproval, consumeMcpApproval };
}
module.exports = { createSqliteStore };
