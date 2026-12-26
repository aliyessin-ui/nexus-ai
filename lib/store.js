"use strict";
// JSON store adapter: the persistence seam for Sahbi AI.
// Interface: load() -> mutable store object, save(), status().
// A future SQLite/Postgres adapter can implement the same interface
// without touching handlers. Single-instance only: the whole store is
// cached in memory and rewritten atomically (tmp + fsync + rename),
// with a .bak rotation and corrupt-file quarantine.
const fs = require("node:fs");
const path = require("node:path");

function createJsonStore({ dataFile, fallbackFile, extraArrayFields = [] }) {
  const backupFile = `${dataFile}.bak`;
  let cache = null;
  let usingFallback = false;

  function emptyStore() {
    const store = { schemaVersion: 1, users: [], sessions: [], demoUsage: {} };
    for (const field of extraArrayFields) store[field] = [];
    return store;
  }
  function parseStore(raw) {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("store is not an object");
    const store = emptyStore();
    store.users = Array.isArray(parsed.users) ? parsed.users : [];
    store.sessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
    store.demoUsage = parsed.demoUsage && typeof parsed.demoUsage === "object" && !Array.isArray(parsed.demoUsage) ? parsed.demoUsage : {};
    for (const field of extraArrayFields) store[field] = Array.isArray(parsed[field]) ? parsed[field] : [];
    return store;
  }
  function quarantineCorruptStore(file) {
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const dest = `${file}.corrupt-${stamp}`;
      if (!fs.existsSync(dest)) fs.copyFileSync(file, dest);
      console.error(`Store: corrupt file quarantined to ${dest}`);
    } catch {}
  }
  function readStoreFile(file) {
    try {
      return { store: parseStore(fs.readFileSync(file, "utf8")), mtimeMs: fs.statSync(file).mtimeMs };
    } catch (err) {
      if (err && err.code !== "ENOENT") quarantineCorruptStore(file);
      return null;
    }
  }
  function pruneStore(store) {
    const now = Date.now();
    store.schemaVersion = 1;
    store.sessions = (store.sessions || []).filter((x) => x && x.expiresAt > now);
    const cutoff = now - 2 * 24 * 60 * 60 * 1000;
    for (const day of Object.keys(store.demoUsage || {})) {
      const t = Date.parse(day);
      if (!Number.isFinite(t) || t < cutoff) delete store.demoUsage[day];
    }
    return store;
  }
  function load() {
    if (cache) return cache;
    const primary = readStoreFile(dataFile);
    const fallback = readStoreFile(fallbackFile);
    const backup = readStoreFile(backupFile);
    const candidates = [primary && { ...primary, fallback: false }, fallback && { ...fallback, fallback: true }, backup && { ...backup, fallback: true }]
      .filter(Boolean).sort((a, b) => b.mtimeMs - a.mtimeMs);
    if (candidates.length && candidates[0].fallback) {
      cache = pruneStore(candidates[0].store);
      usingFallback = true;
      console.error("Store: loaded fallback/backup store");
    } else {
      cache = pruneStore(primary ? primary.store : emptyStore());
    }
    return cache;
  }
  function writeStoreFile(file, store) {
    try { parseStore(fs.readFileSync(file, "utf8")); fs.copyFileSync(file, `${file}.bak`); } catch {}
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.tmp-${process.pid}`;
    const fd = fs.openSync(tmp, "w", 0o600);
    try { fs.writeFileSync(fd, JSON.stringify(store, null, 2)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  }
  function save() {
    const store = load();
    try { writeStoreFile(dataFile, store); usingFallback = false; }
    catch (err) {
      console.error(`Store: primary save failed (${err.code || err.message}), falling back to ${fallbackFile}`);
      writeStoreFile(fallbackFile, store);
      usingFallback = true;
    }
  }
  function status() {
    let writable = false;
    try { fs.mkdirSync(path.dirname(dataFile), { recursive: true }); fs.accessSync(path.dirname(dataFile), fs.constants.W_OK); writable = true; } catch {}
    return { writable, fallback: usingFallback, adapter: "json" };
  }
  return { load, save, status, parseStore, dataFile, fallbackFile, backupFile };
}

module.exports = { createJsonStore };
