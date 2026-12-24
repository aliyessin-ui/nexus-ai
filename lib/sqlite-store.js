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
  db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;");
  db.exec("CREATE TABLE IF NOT EXISTS nexus_state (id INTEGER PRIMARY KEY CHECK (id=1), state TEXT NOT NULL, updated_at TEXT NOT NULL)");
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
    const row = db.prepare("SELECT state FROM nexus_state WHERE id=1").get();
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
    db.prepare("INSERT INTO nexus_state (id, state, updated_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET state=excluded.state, updated_at=excluded.updated_at")
      .run(JSON.stringify(cache), new Date().toISOString());
  }
  function status() {
    let writable = false;
    try { db.prepare("SELECT 1").get(); writable = true; } catch {}
    return { writable, fallback: false, adapter: "sqlite" };
  }
  return { load, save, status };
}
module.exports = { createSqliteStore };
