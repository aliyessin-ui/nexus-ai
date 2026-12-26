"use strict";
// UI languages: dictionary completeness + switcher/RTL markers.
const fs = require("node:fs"), path = require("node:path");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
const root = path.join(__dirname, "..");
const i18n = fs.readFileSync(path.join(root, "public/i18n.js"), "utf8");
const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "public/styles.css"), "utf8");
const sw = fs.readFileSync(path.join(root, "public/sw.js"), "utf8");
const m = i18n.match(/var DICT = (\{[\s\S]*?\n\});/);
ok(!!m, "dictionary present");
const dict = JSON.parse(m[1]);
const keys = Object.keys(dict);
ok(keys.length >= 700, `dictionary has ${keys.length} strings`);
ok(keys.every((k) => dict[k] && typeof dict[k].ar === "string" && dict[k].ar.trim() && typeof dict[k].dz === "string" && dict[k].dz.trim()), "every key has Arabic + Darija");
ok(dict["New task"] && dict["New task"].ar !== "New task" && dict["New task"].dz !== "New task", "core strings translated");
ok(html.includes('data-ui-lang="en"') && html.includes('data-ui-lang="ar"') && html.includes('data-ui-lang="dz"'), "switcher EN/AR/DZ");
ok(html.includes("/i18n.js"), "i18n script loaded");
ok(i18n.includes("sahbi-ui-lang") && i18n.includes("localStorage"), "choice persisted");
ok(i18n.includes('dir: "rtl"') && i18n.includes("ar-DZ"), "RTL for Arabic/Darija");
ok(i18n.includes("#result-body"), "agent/user content excluded");
ok(css.includes('[dir="rtl"]'), "RTL CSS rules");
ok(sw.includes('"/i18n.js"') && sw.includes('SHELL_VERSION = "v12"'), "SW shell includes i18n, bumped");
console.log(`i18n: ${passed} assertions passed`);
