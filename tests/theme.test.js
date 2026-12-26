/* Theme switcher tests */
const fs=require("fs"),path=require("path"),assert=require("assert");
const root=path.join(__dirname,"..");
const html=fs.readFileSync(path.join(root,"public/index.html"),"utf8");
const css=fs.readFileSync(path.join(root,"public/styles.css"),"utf8");
const app=fs.readFileSync(path.join(root,"public/app.js"),"utf8");
const init=fs.readFileSync(path.join(root,"public/theme-init.js"),"utf8");
let n=0;const ok=(c,m)=>{assert(c,m);n++;console.log("ok",n,"-",m);};
ok(html.includes('data-theme-pref="dark"')&&html.includes('data-theme-pref="light"')&&html.includes('data-theme-pref="system"'),"Dark/Light/System control present");
ok(html.indexOf("theme-init.js")>-1&&html.indexOf("theme-init.js")<html.indexOf("styles.css"),"theme-init loads before CSS (no flash)");
ok(html.includes("?v=skills1"),"cache-bust skills1");
ok(init.includes("sahbi-ai-theme")&&init.includes("prefers-color-scheme"),"init reads saved pref + system");
ok(app.includes("localStorage.setItem")&&app.includes("addEventListener(\"change\"")||app.includes('addEventListener("change"'),"persist + system live listener");
ok(css.includes('html[data-theme="light"]')&&css.includes("--ds-color-bg:#eaf7ef")&&css.includes("--ds-color-text:#0a2a1f"),"light tokens mint #EAF7EF");
ok(css.includes("body::before")&&css.includes(".fennec"),"zellige + fennec kept");
ok(!/box-shadow:(?!none)/.test(css.split("fennec1: homepage")[1]||""),"fennec1 layer flat, no shadows");
ok(css.includes("--exact-bg:#0a2a1f")&&css.includes("--exact-bg:#eaf7ef"),"dark #0A2A1F / light #EAF7EF");

ok(html.includes('<p class="tagline-ar" dir="rtl" lang="ar"><span>صاحبك الذكي يساعدك،</span><span>في تلفونك.</span></p>'),"Arabic tagline RTL two lines correct order");
ok(css.includes(".tagline-ar{direction:rtl;text-align:right"),"tagline rtl right-aligned in left block");
ok(css.includes(".bottom-nav{background:var(--exact-surface);opacity:1"),"bottom nav opaque solid");
ok(css.includes("body{padding-bottom:calc(128px"),"page bottom padding clears nav");
ok(css.includes(".fennec-wrap{aspect-ratio:440/594}"),"skills1 cutout aspect 440/594");
ok(css.includes(".hero.exact-hero h1{line-height:1.12}"),"hero line-height 1.12");
console.log(n+" theme assertions passed");
