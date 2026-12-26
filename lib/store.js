"use strict";
// JSON store adapter: the persistence seam for Sahbi AI.
// Interface: load() -> mutable store object, save(), status().
// A future SQLite/Postgres adapter can implement the same interface
// without touching handlers. Single-instance only: the whole store is
// cached in memory and rewritten atomically (tmp + fsync + rename),
// with a .bak rotation and corrupt-file quarantine.
//
// Encryption at rest: when a store keyring is supplied (derived from
// SESSION_SECRET, see lib/store-crypto.js), the whole payload written
// to the primary file, the fallback file and every .bak is an
// AES-256-GCM envelope — never plaintext. A legacy plaintext store is
// migrated on load (loaded, then immediately re-saved encrypted, and
// plaintext backup/fallback copies are overwritten encrypted). An
// envelope that cannot be decrypted (tamper / wrong or missing
// secret) fails closed: load() throws and nothing is quarantined,
// overwritten or started empty, so accounts are never silently lost.
// Plain JSON corruption (not an envelope) keeps the old behaviour:
// quarantine a copy and fall back to the newest readable candidate.
const fs = require("node:fs");
const path = require("node:path");
const { isEncryptedStorePayload, encryptStorePayload, decryptStorePayload, StoreDecryptError } = require("./store-crypto");

function createJsonStore({ dataFile, fallbackFile, extraArrayFields = [], keyring = null }) {
  const backupFile = `${dataFile}.bak`;
  let cache = null;
  let usingFallback = false;

  function emptyStore() {
    const store = { schemaVersion: 1, users: [], sessions: [], demoUsage: {} };
    for (const field of extraArrayFields) store[field] = [];
    return store;
  }
  function normalizeStore(parsed) {
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("store is not an object");
    const store = emptyStore();
    store.users = Array.isArray(parsed.users) ? parsed.users : [];
    store.sessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
    store.demoUsage = parsed.demoUsage && typeof parsed.demoUsage === "object" && !Array.isArray(parsed.demoUsage) ? parsed.demoUsage : {};
    for (const field of extraArrayFields) store[field] = Array.isArray(parsed[field]) ? parsed[field] : [];
    return store;
  }
  // Parse a raw file payload. Returns { store, plaintext, needsReencrypt }.
  // Throws StoreDecryptError for an undecryptable envelope (fail closed);
  // any other throw means ordinary corruption.
  function parseStorePayload(raw) {
    if (isEncryptedStorePayload(raw)) {
      const { plaintext, needsReencrypt } = decryptStorePayload(keyring, raw);
      return { store: normalizeStore(JSON.parse(plaintext)), plaintext: false, needsReencrypt };
    }
    return { store: normalizeStore(JSON.parse(raw)), plaintext: true, needsReencrypt: false };
  }
  function parseStore(raw) {
    return parseStorePayload(raw).store;
  }
  function serializeStore(store) {
    const json = JSON.stringify(store, null, 2);
    return keyring ? encryptStorePayload(keyring, json) : json;
  }
  function quarantineCorruptStore(file) {
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const dest = `${file}.corrupt-${stamp}`;
      if (!fs.existsSync(dest)) {
        if (keyring) {
          // Never leave a plaintext quarantine copy behind: encrypt the
          // raw corrupt bytes (whatever they are) into an envelope.
          fs.writeFileSync(dest, encryptStorePayload(keyring, fs.readFileSync(file, "utf8")), { mode: 0o600 });
        } else {
          fs.copyFileSync(file, dest);
        }
      }
      console.error(`Store: corrupt file quarantined to ${dest}`);
    } catch {}
  }
  function readStoreFile(file) {
    let raw;
    try {
      raw = fs.readFileSync(file, "utf8");
    } catch (err) {
      if (err && err.code !== "ENOENT") quarantineCorruptStore(file);
      return null;
    }
    let mtimeMs = 0;
    try { mtimeMs = fs.statSync(file).mtimeMs; } catch {}
    try {
      const parsed = parseStorePayload(raw);
      return { ...parsed, mtimeMs };
    } catch (err) {
      // Decrypt failure is NOT corruption. It is reported to load(),
      // which fails closed if this is the newest store file (never
      // quarantine-and-start-empty, never silently use an older backup
      // and lose newer data). A decrypt-failed older copy next to a
      // readable newer store is overwritten encrypted by the scrub.
      if (err instanceof StoreDecryptError) return { decryptError: err, mtimeMs };
      quarantineCorruptStore(file);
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
  function writeRawFile(file, content) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.tmp-${process.pid}`;
    const fd = fs.openSync(tmp, "w", 0o600);
    try { fs.writeFileSync(fd, content); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  }
  function writeStoreFile(file, store) {
    // Rotate the previous contents into .bak first — but if the previous
    // file is legacy plaintext (or under the old key) and encryption is
    // on, re-encrypt it: a .bak must never keep plaintext around.
    try {
      const previousRaw = fs.readFileSync(file, "utf8");
      const previous = parseStorePayload(previousRaw);
      const backupContent = keyring && (previous.plaintext || previous.needsReencrypt)
        ? encryptStorePayload(keyring, JSON.stringify(previous.store, null, 2))
        : previousRaw;
      writeRawFile(`${file}.bak`, backupContent);
    } catch (err) {
      if (err instanceof StoreDecryptError) throw err;
      // No readable previous store: nothing worth backing up.
    }
    writeRawFile(file, serializeStore(store));
  }
  // Overwrite any plaintext (or old-key) copies in the other store files
  // with an encrypted copy of the current store, so migration does not
  // leave user data readable in a backup/fallback file.
  function scrubPlaintextCopies(store) {
    if (!keyring) return;
    // The .bak next to the primary is overwritten with an encrypted copy.
    try {
      const raw = fs.readFileSync(backupFile, "utf8");
      if (!isEncryptedStorePayload(raw) || decryptStorePayload(keyring, raw).needsReencrypt) {
        writeRawFile(backupFile, serializeStore(store));
        console.error(`Store: overwrote plaintext/old-key backup at ${backupFile} with an encrypted one`);
      }
    } catch (err) {
      if (err instanceof StoreDecryptError) {
        // Undecryptable older backup (the live store already loaded):
        // replace it with an encrypted copy of the current store.
        try { writeRawFile(backupFile, serializeStore(store)); } catch {}
      }
      // Missing/unreadable backup: nothing to scrub.
    }
    // The fallback file lives in the shared OS temp directory. A stale
    // plaintext/old-key/undecryptable copy there is deleted rather than
    // overwritten, so it can never resurrect as a "newer" store for a
    // later run with a different DATA_FILE or secret. (Skipped while
    // the fallback is the live store because the primary is unwritable;
    // save() already writes it encrypted in that case.)
    // Pre-encryption quarantine copies (*.corrupt-*) may still hold
    // plaintext user data: encrypt their raw contents in place.
    for (const base of [dataFile, fallbackFile]) {
      try {
        const dir = path.dirname(base);
        const prefix = `${path.basename(base)}.corrupt-`;
        for (const name of fs.readdirSync(dir)) {
          if (!name.startsWith(prefix)) continue;
          const file = path.join(dir, name);
          try {
            const raw = fs.readFileSync(file, "utf8");
            if (!isEncryptedStorePayload(raw)) writeRawFile(file, encryptStorePayload(keyring, raw));
          } catch {}
        }
      } catch {}
    }
    if (!usingFallback) {
      for (const file of [fallbackFile, `${fallbackFile}.bak`]) {
        try {
          const raw = fs.readFileSync(file, "utf8");
          if (!isEncryptedStorePayload(raw) || decryptStorePayload(keyring, raw).needsReencrypt) {
            fs.unlinkSync(file);
            console.error(`Store: removed plaintext/old-key fallback copy at ${file}`);
          }
        } catch (err) {
          if (err instanceof StoreDecryptError) { try { fs.unlinkSync(file); } catch {} }
        }
      }
    }
  }
  function load() {
    if (cache) return cache;
    const primary = readStoreFile(dataFile);
    const fallback = readStoreFile(fallbackFile);
    const backup = readStoreFile(backupFile);
    const all = [primary && { ...primary, fallback: false }, fallback && { ...fallback, fallback: true }, backup && { ...backup, fallback: true }]
      .filter(Boolean).sort((a, b) => b.mtimeMs - a.mtimeMs);
    if (all.length && all[0].decryptError) throw all[0].decryptError;
    const candidates = all.filter((c) => !c.decryptError);
    const chosen = candidates[0] || null;
    if (chosen && chosen.fallback) {
      cache = pruneStore(chosen.store);
      usingFallback = true;
      console.error("Store: loaded fallback/backup store");
    } else {
      cache = pruneStore(primary ? primary.store : emptyStore());
    }
    if (keyring && chosen && (chosen.plaintext || chosen.needsReencrypt)) {
      // Migrate now, not on some later save: re-save encrypted under the
      // current key and scrub plaintext copies, so a crash right after
      // boot cannot leave the store readable at rest.
      console.error(chosen.plaintext
        ? "Store: migrating plaintext store to encrypted-at-rest"
        : "Store: re-encrypting store under the current SESSION_SECRET");
      save();
    }
    if (keyring) scrubPlaintextCopies(cache);
    return cache;
  }
  function save() {
    const store = load();
    try { writeStoreFile(dataFile, store); usingFallback = false; }
    catch (err) {
      if (err instanceof StoreDecryptError) throw err;
      console.error(`Store: primary save failed (${err.code || err.message}), falling back to ${fallbackFile}`);
      writeStoreFile(fallbackFile, store);
      usingFallback = true;
    }
  }
  function status() {
    let writable = false;
    try { fs.mkdirSync(path.dirname(dataFile), { recursive: true }); fs.accessSync(path.dirname(dataFile), fs.constants.W_OK); writable = true; } catch {}
    return { writable, fallback: usingFallback, adapter: "json", encrypted: Boolean(keyring) };
  }
  return { load, save, status, parseStore, dataFile, fallbackFile, backupFile };
}

module.exports = { createJsonStore };
