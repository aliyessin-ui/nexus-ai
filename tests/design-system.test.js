"use strict";
const fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
const app = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "public/styles.css"), "utf8");
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log("ok", n, "-", m); };

// A) Sahbi UI tokens
["--ds-color-bg","--ds-color-primary","--ds-color-accent","--ds-space-4","--ds-radius-lg","--ds-font-md","--ds-touch"].forEach(t =>
  ok(css.includes(t + ":"), "token defined " + t));
ok(css.includes("--accent:var(--ds-color-primary)"), "legacy vars alias tokens");
ok(/\.solid-btn[^{]*\{[^}]*var\(--ds-color-primary\)/.test(css), "buttons use tokens");
ok(/\.connector-chip[^{]*\{[^}]*var\(--ds-radius-full\)/.test(css), "chips use tokens");
ok(/\.side-drawer\{[^}]*var\(--ds-color-bg-2\)/.test(css), "drawer uses tokens");
const dsBlock = css.slice(css.indexOf("Design system: token-based"));
ok(!/box-shadow:(?!none)/.test(dsBlock) && !dsBlock.includes("animation:") || dsBlock.includes("animation:none"), "ds components flat");
ok(fs.existsSync(path.join(root, "DESIGN.md")), "DESIGN.md exists");

// Emerald night retheme tokens
ok(css.includes("--ds-color-primary:#14965e") && css.includes("--ds-color-bg:#0a2a1f") && css.includes("--ds-color-bg-2:#0e3527"), "fennec1 emerald primary/bg tokens");
ok(css.includes("--ds-color-text:#eaf7ef") && css.includes("--ds-color-muted:#a8d8bf") && css.includes("--ds-color-accent-2:#82bea0") && css.includes("--ds-color-on-primary:#ffffff"), "fennec1 text/muted/accent/on-primary tokens");
["#eaf4ef","#cde5d9","#aad2be","#82bea0","#4da277","#3f8562","#31684c","#234b37","#173124"].forEach(c =>
  ok(css.includes(c), "palette " + c));
ok(!/#7c3aed|#22d3ee|#e879f9|#05051a|%238b5cf6|%2322d3ee|#007a3d|#85bfa2/i.test(css), "no purple/cyan/fuchsia/navy/old-green left in CSS");
ok(html.includes('value="emerald-night" selected') && html.includes('id="ds-color" value="#4da277"'), "ds tool defaults Emerald night");

// B) User tool UI
ok(html.includes("Design System · نظام التصميم") && html.includes('id="ds-preset"') && html.includes('id="ds-color"'), "ds tool UI");
["emerald-night","algerian-green","deep-forest","mint"].forEach(p =>
  ok(html.includes('value="' + p + '"'), "preset " + p));
ok(html.includes('id="ds-palette"') && html.includes('id="ds-preview"') && html.includes('id="ds-contrast"') && html.includes('id="ds-export"'), "palette/preview/contrast/export");
ok(!/https?:\/\//.test(html.slice(html.indexOf('id="ds-tool"'), html.indexOf('id="ds-tool"') + 2000)), "no external URLs in ds tool");

// Logic units (extract pure block)
const logic = app.slice(app.indexOf("/* DS-LOGIC-START */"), app.indexOf("/* DS-LOGIC-END */"));
const SahbiDS = new Function(logic + "; return SahbiDS;")();
ok(SahbiDS.isHex("#7c3aed") && !SahbiDS.isHex("red") && !SahbiDS.isHex("#12345"), "hex validation");
ok(SahbiDS.shade("#7c3aed", 500) === "#7c3aed", "shade 500 is base");
ok(SahbiDS.luminance(SahbiDS.shade("#7c3aed", 100)) > SahbiDS.luminance(SahbiDS.shade("#7c3aed", 900)), "shades lighten/darken");
ok(SahbiDS.contrast("#000000", "#ffffff") === 21, "black/white contrast 21");
ok(SahbiDS.contrast("#ffffff", "#ffffff") === 1, "same color contrast 1");
const t = SahbiDS.buildTokens("emerald-night", "#4da277");
ok(t.preset === "emerald-night" && t.space[4] === "16px", "buildTokens preset+spacing");
ok(JSON.stringify(t.color.palette) === JSON.stringify({100:"#eaf4ef",200:"#cde5d9",300:"#aad2be",400:"#82bea0",500:"#4da277",600:"#3f8562",700:"#31684c",800:"#234b37",900:"#173124"}), "emerald exact palette");
ok(t.color.onPrimary === "#0d1f16" && SahbiDS.contrast(t.color.onPrimary, t.color.primary) >= 4.5, "dark on-primary AA");
ok(SahbiDS.buildTokens("nope", "bad").color.primary === "#4da277", "invalid preset/color falls back to emerald");
const cssOut = SahbiDS.toCss(t);
ok(cssOut.startsWith(":root {") && cssOut.includes("--ds-color-primary: #4da277;") && cssOut.includes("--ds-font-md:"), "CSS export format");
ok(app.includes("sahbi-design-tokens.css") && app.includes("sahbi-design-tokens.json"), "download css/json");
ok(app.includes("textContent") && !logic.includes("innerHTML"), "textContent rendering, no innerHTML in logic");
console.log(n + " assertions passed");
