"use strict";
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
let n = 0;
function ok(cond, msg) { if (!cond) { console.error("FAIL:", msg); process.exit(1); } n++; console.log("ok -", msg); }
ok(!html.includes('id="byok-guide"'), "no in-app beginner guide in open source");
ok(readme.includes("### BYOK") && readme.includes("Poe") && readme.includes("never stored"), "README BYOK note with Poe, keys not stored");
console.log(`byok-guide: ${n} assertions passed`);
