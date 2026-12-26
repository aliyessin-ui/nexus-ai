"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
let passed = 0;
function ok(name, fn) { fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-sqlite-"));
const jsonFile = path.join(dir, "store.json");
fs.writeFileSync(jsonFile, JSON.stringify({ users: [{ id: "u1", email: "a@example.com" }], sessions: [], demoUsage: {} }));
try { require("node:sqlite"); } catch { console.log("skip - node:sqlite unavailable (Node < 22)"); process.exit(0); }
const { createSqliteStore } = require("../lib/sqlite-store");
const dataFile = path.join(dir, "nexus.db");
const store = createSqliteStore({ dataFile, jsonFile, extraArrayFields: [] });
const secondStore = createSqliteStore({ dataFile, jsonFile: null, extraArrayFields: [] });
ok("migrates JSON store on first boot", () => assert.strictEqual(store.load().users[0].email, "a@example.com"));
ok("save + reload persists", () => {
  store.load().users.push({ id: "u2", email: "b@example.com" });
  store.save();
  const again = createSqliteStore({ dataFile: path.join(dir, "nexus.db"), jsonFile: null, extraArrayFields: [] });
  assert.strictEqual(again.load().users.length, 2);
});
ok("status reports sqlite adapter", () => assert.strictEqual(store.status().adapter, "sqlite"));
ok("MCP approvals are shared and single-use across SQLite connections", () => {
  const id = "mcp-approval-test";
  store.issueMcpApproval(id, "bound-fingerprint", Date.now() + 60_000);
  const approval = secondStore.consumeMcpApproval(id);
  assert.strictEqual(approval.fingerprint, "bound-fingerprint");
  assert.ok(approval.expiresAt > Date.now());
  assert.strictEqual(store.consumeMcpApproval(id), null);
});
console.log(`\n${passed} assertions passed`);
