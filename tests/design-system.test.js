"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "public/styles.css"), "utf8");
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log("ok", n, "-", m); };

// A) Nexus UI tokens
["--ds-color-bg","--ds-color-primary","--ds-color-accent","--ds-space-4","--ds-radius-lg","--ds-font-md","--ds-touch"].forEach(t =>
  ok(css.includes(t + ":"), "token defined " + t));
ok(css.includes("--accent:var(--ds-color-primary)"), "legacy vars alias tokens");
ok(/\.solid-btn[^{]*\{[^}]*var\(--ds-color-primary\)/.test(css), "buttons use tokens");
ok(/\.connector-chip[^{]*\{[^}]*var\(--ds-radius-full\)/.test(css), "chips use tokens");
ok(/\.side-drawer\{[^}]*var\(--ds-color-bg-2\)/.test(css), "drawer uses tokens");
const dsBlock = css.slice(css.indexOf("Design system: token-based"));
ok(!/box-shadow:(?!none)/.test(dsBlock) && !dsBlock.includes("animation:") || dsBlock.includes("animation:none"), "ds components flat");
ok(fs.existsSync(path.join(root, "DESIGN.md")), "DESIGN.md exists");

// Algerian green retheme tokens
ok(css.includes("--ds-color-primary:#007a3d") && css.includes("--ds-color-bg:#04150c") && css.includes("--ds-color-bg-2:#072416"), "green primary/bg tokens");
ok(css.includes("--ds-color-text:#e0efe8") && css.includes("--ds-color-muted:#85bfa2") && css.includes("--ds-color-accent:#85bfa2"), "green text/muted/accent tokens");
["#e0efe8","#b8dac9","#85bfa2","#4da277","#007a3d","#006432","#004e27","#00381c","#002512"].forEach(c =>
  ok(css.includes(c), "palette " + c));
ok(!/#7c3aed|#22d3ee|#e879f9|#05051a/i.test(css), "no purple/cyan/fuchsia/navy left in CSS");
ok(html.includes('value="algerian-green" selected') && html.includes('id="ds-color" value="#007a3d"'), "ds tool defaults Algerian green");

// B) User tool UI
ok(html.includes("Design System · نظام التصميم") && html.includes('id="ds-preset"') && html.includes('id="ds-color"'), "ds tool UI");
["nexus-dark","light-clean","algerian-green","warm-sand","ocean"].forEach(p =>
  ok(html.includes('value="' + p + '"'), "preset " + p));
ok(html.includes('id="ds-palette"') && html.includes('id="ds-preview"') && html.includes('id="ds-contrast"') && html.includes('id="ds-export"'), "palette/preview/contrast/export");
ok(!/https?:\/\//.test(html.slice(html.indexOf('id="ds-tool"'), html.indexOf('id="ds-tool"') + 2000)), "no external URLs in ds tool");

// Logic units (extract pure block)
const logic = app.slice(app.indexOf("/* DS-LOGIC-START */"), app.indexOf("/* DS-LOGIC-END */"));
const NexusDS = new Function(logic + "; return NexusDS;")();
ok(NexusDS.isHex("#7c3aed") && !NexusDS.isHex("red") && !NexusDS.isHex("#12345"), "hex validation");
ok(NexusDS.shade("#7c3aed", 500) === "#7c3aed", "shade 500 is base");
ok(NexusDS.luminance(NexusDS.shade("#7c3aed", 100)) > NexusDS.luminance(NexusDS.shade("#7c3aed", 900)), "shades lighten/darken");
ok(NexusDS.contrast("#000000", "#ffffff") === 21, "black/white contrast 21");
ok(NexusDS.contrast("#ffffff", "#ffffff") === 1, "same color contrast 1");
const t = NexusDS.buildTokens("algerian-green", "#007a3d");
ok(t.preset === "algerian-green" && t.color.palette[500] === "#007a3d" && t.space[4] === "16px", "buildTokens preset+palette+spacing");
ok(NexusDS.buildTokens("nope", "bad").color.primary === "#007a3d", "invalid preset/color falls back");
const cssOut = NexusDS.toCss(t);
ok(cssOut.startsWith(":root {") && cssOut.includes("--ds-color-primary: #007a3d;") && cssOut.includes("--ds-font-md:"), "CSS export format");
ok(app.includes("nexus-design-tokens.css") && app.includes("nexus-design-tokens.json"), "download css/json");
ok(app.includes("textContent") && !logic.includes("innerHTML"), "textContent rendering, no innerHTML in logic");
console.log(n + " assertions passed");
