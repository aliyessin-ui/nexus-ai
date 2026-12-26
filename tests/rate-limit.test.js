"use strict";
/* Shared rate limits (issue #55): two instances sharing one SQLite
   database count against the same buckets; in-memory fallback keeps
   the original semantics exactly. */
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { createRateLimiter } = require("../lib/rate-limit");
const { createSqliteStore } = require("../lib/sqlite-store");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }

// In-memory fallback semantics (unchanged from the original buckets).
const mem = createRateLimiter();
ok(mem.shared === false, "no backend: in-memory mode");
const t0 = 1_000_000;
ok(mem.hit("auth:ip1", 3, 60_000, t0) === 0, "hit 1 allowed");
ok(mem.hit("auth:ip1", 3, 60_000, t0 + 1000) === 0, "hit 2 allowed");
ok(mem.hit("auth:ip1", 3, 60_000, t0 + 2000) === 0, "hit 3 allowed (at limit)");
ok(mem.hit("auth:ip1", 3, 60_000, t0 + 3000) === 57, "hit 4 rejected with retry-after");
ok(mem.hit("auth:ip2", 3, 60_000, t0 + 3000) === 0, "different bucket unaffected");
ok(mem.hit("auth:ip1", 3, 60_000, t0 + 60_000) === 0, "window resets after expiry");

// Shared backend failure falls back to bounded in-memory counting.
const broken = createRateLimiter({ sharedHit() { throw new Error("db locked"); } });
ok(broken.hit("k", 1, 60_000, t0) === 0 && broken.hit("k", 1, 60_000, t0) > 0,
  "shared backend failure: in-memory fallback still limits");

// Two instances, one SQLite database: limits are shared, not doubled.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-rate-"));
try {
  const dataFile = path.join(dir, "sahbi.db");
  const jsonFile = path.join(dir, "sahbi.json");
  const instanceA = createSqliteStore({ dataFile, jsonFile });
  const instanceB = createSqliteStore({ dataFile, jsonFile });
  const limiterA = createRateLimiter({ sharedHit: (...a) => instanceA.rateLimitHit(...a) });
  const limiterB = createRateLimiter({ sharedHit: (...a) => instanceB.rateLimitHit(...a) });
  ok(limiterA.shared && limiterB.shared, "sqlite backend: shared mode");
  const now = Date.now();
  ok(limiterA.hit("auth:ip9", 3, 60_000, now) === 0, "instance A hit 1 allowed");
  ok(limiterB.hit("auth:ip9", 3, 60_000, now) === 0, "instance B hit 2 allowed");
  ok(limiterA.hit("auth:ip9", 3, 60_000, now) === 0, "instance A hit 3 allowed (shared count at limit)");
  ok(limiterB.hit("auth:ip9", 3, 60_000, now) > 0, "instance B hit 4 rejected: limit shared, not per-instance");
  ok(limiterA.hit("auth:other", 3, 60_000, now) === 0, "other bucket unaffected across instances");
  ok(limiterB.hit("auth:ip9", 3, 60_000, now + 61_000) === 0, "shared window resets after expiry");
  // Bounded writes: one row per bucket, expired rows cleaned up.
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(dataFile);
  const rows = db.prepare("SELECT bucket_id, count FROM rate_limits ORDER BY bucket_id").all();
  db.close();
  ok(rows.length === 1 && rows[0].bucket_id === "auth:ip9",
    `one bounded row per bucket, expired rows cleaned (${rows.length} row left)`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} assertions passed`);
