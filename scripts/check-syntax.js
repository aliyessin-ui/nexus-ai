"use strict";
// Syntax-check every JS file in the repo so a new file can never be
// silently missed by a hand-maintained list (issue #49). Zero deps.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const dirs = ["lib", "public", "skills", "scripts", "tests"];
const files = ["server.js"];
for (const dir of dirs) {
  for (const name of fs.readdirSync(path.join(root, dir)).sort()) {
    if (name.endsWith(".js")) files.push(path.join(dir, name));
  }
}
let failed = 0;
for (const file of files) {
  const r = spawnSync(process.execPath, ["--check", path.join(root, file)], { encoding: "utf8" });
  if (r.status !== 0) {
    failed++;
    console.error(`✗ ${file}\n${r.stderr || r.stdout}`);
  }
}
if (failed) {
  console.error(`${failed}/${files.length} files failed syntax check`);
  process.exit(1);
}
console.log(`syntax ok: ${files.length} files`);
