"use strict";
/* fennec1 homepage: preview layout, wiring, no plans/Polar/Instagram agent */
const fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "public/styles.css"), "utf8");
const app = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log("ok", n, "-", m); };

ok(html.includes("?v=fennec1") && !html.includes("?v=theme1"), "cache-bust fennec1 only");
ok(html.includes('class="brand-logo"') && html.includes('Nexus <span class="brand-ai">AI</span>'), "geometric logo + Nexus AI (AI green)");
ok(html.includes('id="header-account"') && html.includes("bell-dot"), "bell in header");
ok(html.indexOf('id="drawer-toggle"') < html.indexOf("avatar-zellige") && html.indexOf("avatar-zellige") < html.indexOf('id="header-avatar"'), "circular zellige avatar is drawer-toggle with signed-in initial slot");
ok(html.includes('data-theme-pref="dark"') && html.includes("<span>Dark</span>") && html.includes("<span>Light</span>") && html.includes("<span>System</span>"), "Dark/Light/System pill with icons+labels");
ok(css.includes(".theme-switch{display:flex;width:100%") && css.includes('.theme-btn[aria-pressed="true"]{background:var(--exact-selected)'), "full-width pill, selected filled");
ok(html.includes("✦</span> MADE FOR ALGERIA"), "badge MADE FOR ALGERIA");
ok(html.includes("Your AI.<br />") && html.includes('class="hero-green">Your<br />workforce.</span>'), "Your AI. / Your workforce. green");
ok(html.includes("ذكاؤك الاصطناعي...") && html.includes("قوة عملك."), "Arabic tagline");
ok(html.includes("Tasks, docs &amp; ideas — done with you, in Arabic and English."), "English subline");
ok(html.includes('class="fennec fennec-img" src="data:image/webp;base64,') && html.includes("fennec-arch") && html.includes("zellige-star") && html.includes("sparkle-star"), "sitting fennec + zellige arch/sparkles");
ok((html.match(/data-scroll-composer/g) || []).length === 2 && html.includes("Try the demo") && html.includes('class="play-btn"'), "Try the demo pill + play circle scroll to composer");
ok(html.includes("<h2>New task</h2>") && html.includes("⌘ K"), "New task card + Cmd K");
ok(html.includes('placeholder="Ask Nexus anything..."'), "placeholder Ask Nexus anything...");
["composer-plus", "composer-attach", "composer-image-btn", "composer-mic", "composer-file", "composer-image"].forEach(id =>
  ok(html.includes('id="' + id + '"'), "composer tool " + id));
ok(/id="run" class="run-btn send-btn" aria-label="Run agent"/.test(html), "green send circle is Run agent (#run kept)");
["provider", "byok-key", "model", "search-provider", "result-panel", "agents"].forEach(id =>
  ok(html.includes('id="' + id + '"'), "kept id " + id));
ok(html.indexOf('id="run"') < html.indexOf("<summary>Advanced</summary>") && html.indexOf('class="quick-chips"') < html.indexOf('id="result-panel"'), "Advanced/BYOK below toolbar, result below chips");
["Summarize", "Write", "Code", "Translate"].forEach(label =>
  ok(html.includes(">" + label + "</button>") || html.includes(label + "</button>"), "chip " + label));
ok(html.includes('class="bottom-nav"') && html.includes('bottom-nav-item active" href="#top" aria-current="page"'), "fixed bottom nav, Home active");
ok(css.includes(".bottom-nav{position:fixed"), "bottom nav fixed");
ok(html.includes('data-drawer-target="history-panel">') && html.includes("<span>Tasks</span>"), "Tasks opens drawer history");
ok(html.includes('data-drawer-target="tools-panel">') && html.includes("<span>Library</span>"), "Library opens drawer tools");
ok(html.includes('data-drawer-target="account">') && html.includes("<span>Settings</span>"), "Settings opens drawer account");
ok(app.includes("initExactComposer") && app.includes("data-scroll-composer") && app.includes('"k"'), "demo scroll + Cmd/Ctrl+K wired");
ok(app.includes("SpeechRecognition") && app.includes("file.text()") && app.includes("createObjectURL"), "mic/attach/image wired");
ok(app.includes('els.run.setAttribute("aria-label", "Run agent")'), "send icon restored after run");
ok(css.includes("--exact-bg:#0a2a1f") && css.includes("--exact-bg:#eaf7ef"), "Dark #0A2A1F / Light #EAF7EF");
const exactCss = css.split("fennec1: homepage")[1] || "";
ok(!/box-shadow:(?!none)/.test(exactCss) && !exactCss.includes("linear-gradient") && !exactCss.includes("backdrop-filter:blur"), "flat emerald: no shadow/gradient/blur in fennec1");
ok(!/polar|plans-list|subscription/i.test(html), "no Polar/plans/subscriptions on homepage");
ok(!/instagram-agent|\/ig-[a-z]/i.test(html + app), "no Instagram agent");
console.log(n + " homepage assertions passed");
