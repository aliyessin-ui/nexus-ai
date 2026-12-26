"use strict";
// PWA smoke: manifest, service worker, icons, share target, CSP.
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn } = require("node:child_process");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-pwa-"));
  const port = 3437;
  const child = spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: path.join(tmp, "data.json"), SESSION_SECRET: "test-session-secret" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 50; i++) { try { const r = await fetch(base + "/api/health"); if (r.ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
    let res = await fetch(base + "/manifest.webmanifest");
    ok(res.status === 200 && (res.headers.get("content-type") || "").includes("manifest"), "manifest served with manifest MIME");
    const manifest = await res.json();
    ok(manifest.name === "Sahbi AI" && manifest.display === "standalone" && manifest.start_url === "/" && manifest.scope === "/", "manifest identity/display/scope");
    ok(manifest.theme_color === "#4da277" && manifest.icons.length >= 3 && manifest.icons.some((i) => i.purpose === "maskable"), "manifest theme + maskable icon");
    ok(manifest.share_target && manifest.share_target.params.text === "shared_text", "manifest share target");
    for (const icon of manifest.icons) {
      res = await fetch(base + icon.src);
      const buf = Buffer.from(await res.arrayBuffer());
      ok(res.status === 200 && (res.headers.get("content-type") || "").includes("image/png") && buf.subarray(1, 4).toString() === "PNG", `${icon.src} real PNG`);
    }
    res = await fetch(base + "/sw.js");
    const sw = await res.text();
    ok(res.status === 200 && sw.includes("SHELL_VERSION") && sw.includes("/api/") && sw.includes("offline.html"), "service worker served with API bypass + offline fallback");
    ok(sw.includes('const SHELL_VERSION = "v11"') && sw.includes("sahbi-shell-${SHELL_VERSION}"), "single version source: cache name derived from SHELL_VERSION v11");
    ok(!/sahbi-shell-v\d/.test(sw), "no hard-coded cache version elsewhere in sw.js");
    ok(sw.includes("isShellNavigation") && sw.includes("res.ok && isShellNavigation"), "navigation caching only caches shell as shell (not legal/404 as home)");
    ok(sw.includes("SHELL_PATHS.has(url.pathname)"), "only shell assets cached");
    const installBlock = sw.slice(sw.indexOf('"install"'), sw.indexOf('"activate"'));
    ok(!installBlock.includes("self.skipWaiting"), "install does not skipWaiting (no forced takeover while typing)");
    res = await fetch(base + "/offline.html");
    ok(res.status === 200 && (await res.text()).includes("offline"), "offline page served");
    res = await fetch(base + "/pwa.js");
    const pwa = await res.text();
    ok(pwa.includes("beforeinstallprompt") && pwa.includes("shared_text") && pwa.includes("showNotification"), "pwa.js install + share + notifications");
    ok(pwa.includes("Update ready") && pwa.includes("userIsTyping") && pwa.includes("updateConfirmed"), "update flow: banner + typing guard + confirm before reload");
    ok(pwa.includes("!updateConfirmed"), "controllerchange does not reload unconfirmed/first install");
    ok(!/sahbi-shell-v\d|SHELL_VERSION\s*=/.test(pwa), "pwa.js does not duplicate cache version");
    res = await fetch(base + "/");
    const html = await res.text();
    const csp = res.headers.get("content-security-policy") || "";
    ok(html.includes('rel="manifest"') && html.includes("/pwa.js") && html.includes("pwa-notify-optin"), "homepage links manifest + pwa.js + notify opt-in");
    ok(csp.includes("worker-src 'self'") && csp.includes("manifest-src 'self'"), "CSP allows own SW + manifest");
    console.log(`\n${passed} assertions passed`);
  } finally { child.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
}
main().catch((err) => { console.error(err); process.exit(1); });
