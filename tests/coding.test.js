"use strict";
/* Coding projects: pure core (zip round-trip, fence parsing, packing,
   HTML inlining) + GitHub write route against a local mock upstream.
   No real tokens, no live GitHub. */
const assert = require("node:assert");
const zlib = require("node:zlib");
const http = require("node:http"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { spawn } = require("node:child_process");
const C = require("../public/coding.js");
const F = require("../public/files.js");
let passed = 0;
function ok(name, cond) { assert.ok(cond, name); passed++; console.log(`ok ${passed} - ${name}`); }
function listen(s) { return new Promise((r) => s.listen(0, "127.0.0.1", () => r(s.address().port))); }

(async () => {
  // Fence parsing
  ok("fence lang+path", JSON.stringify(C.parseFenceInfo("js src/app.js")) === JSON.stringify({ lang: "javascript", path: "src/app.js" }) || C.parseFenceInfo("js src/app.js").path === "src/app.js");
  ok("fence path only", C.parseFenceInfo("src/app.js").path === "src/app.js" && C.parseFenceInfo("src/app.js").lang === "javascript");
  ok("fence path attr", C.parseFenceInfo('python path=main.py').path === "main.py");
  ok("fence lang only", C.parseFenceInfo("html").lang === "html" && C.parseFenceInfo("html").path === "");
  const blocks = C.parseCodeBlocks("Intro\n```js src/a.js\nconsole.log(1)\n```\nmid\n```css\nbody{}\n```\n```index.html\n<h1>x</h1>\n```");
  ok("parse blocks", blocks.length === 3 && blocks[0].path === "src/a.js" && blocks[1].path === "" && blocks[2].path === "index.html");
  ok("safePath traversal", C.safePath("../../etc/passwd") === "etc/passwd" && C.safePath("") === "");
  // Pack
  const packed = C.packProject([{ path: "a.js", content: "x".repeat(100) }, { path: "b.js", content: "y".repeat(9000) }]);
  ok("pack truncates honestly", packed.truncated && packed.text.includes("a.js") && packed.text.includes("omitted"));
  // Inline HTML
  const html = C.inlineHtml([
    { path: "index.html", content: '<link rel="stylesheet" href="style.css"><h1>Hi</h1><script src="app.js"></script>' },
    { path: "style.css", content: "h1{color:#4da277}" },
    { path: "app.js", content: "console.log(2)" },
  ], "index.html");
  ok("inline css+js", html.includes("<style>") && html.includes("#4da277") && html.includes("console.log(2)") && !html.includes('src="app.js"'));
  // ZIP export/import round-trip via NexusFiles
  const enc = new TextEncoder(), dec = new TextDecoder();
  const zip = F.zipWrite([
    { name: "index.html", data: enc.encode("<h1>Hi</h1>") },
    { name: "src/app.js", data: enc.encode("console.log(3)") },
    { name: "img/logo.png", data: new Uint8Array([137, 80, 78, 71, 0, 1]) },
  ]);
  const map = await F.zipRead(zip, async (b) => zlib.inflateRawSync(b));
  const imported = C.importZipEntries(map, (b) => dec.decode(b));
  ok("zip round-trip", imported.files.length === 2 && imported.skipped === 1 && imported.files[1].content === "console.log(3)");

  // GitHub write route with mock upstream
  const seen = [];
  const mock = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c));
    req.on("end", () => {
      let json = null; try { json = JSON.parse(b || "{}"); } catch {}
      seen.push({ url: req.url, method: req.method, auth: req.headers.authorization || "", body: json });
      const send = (code, o) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
      if (req.method === "GET" && req.url.includes("/contents/existing.js")) return send(200, { sha: "abc123" });
      if (req.method === "GET" && req.url.includes("/contents/")) return send(404, { message: "Not Found" });
      if (req.method === "PUT" && req.url.includes("/contents/")) return send(200, { content: { html_url: "https://example.com/file" } });
      if (req.method === "POST" && req.url.endsWith("/issues")) return send(201, { number: 7, html_url: "https://example.com/issues/7" });
      return send(404, {});
    });
  });
  const mockPort = await listen(mock);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-coding-"));
  const port = 3477;
  const child = spawn(process.execPath, ["server.js"], {
    cwd: path.join(__dirname, ".."),
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: path.join(tmp, "data.json"), SESSION_SECRET: "test-session-secret", GITHUB_API_BASE_URL: `http://127.0.0.1:${mockPort}` },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    for (let i = 0; i < 50; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) break; } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    const cookies = {}; let csrf = "";
    async function req(p, body) {
      const h = { "Content-Type": "application/json" };
      if (Object.keys(cookies).length) h.Cookie = Object.entries(cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join(";");
      if (csrf) h["X-CSRF-Token"] = csrf;
      const res = await fetch(`http://127.0.0.1:${port}${p}`, body === undefined ? { headers: h } : { method: "POST", headers: h, body: JSON.stringify(body) });
      for (const line of (res.headers.getSetCookie ? res.headers.getSetCookie() : [])) {
        const [pair] = line.split(";"); const i = pair.indexOf("=");
        cookies[pair.slice(0, i)] = decodeURIComponent(pair.slice(i + 1));
      }
      const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
      if (json && json.csrfToken) csrf = json.csrfToken;
      return { status: res.status, json, text };
    }
    await req("/api/me");
    let r = await req("/api/auth/register", { email: "coder@example.com", password: "correct-horse-123" });
    ok("register", r.status === 201 || r.status === 200);
    const base = { action: "put-file", confirmed: true, owner: "owner", repo: "repo", path: "new.js", content: "console.log(9)", token: "test-token-123" };
    r = await req("/api/github-write", { ...base, confirmed: false });
    ok("confirmation required", r.status === 400 && /Confirmation/.test(r.json.error));
    r = await req("/api/github-write", { ...base, token: "" });
    ok("missing token rejected", r.status === 400 && /token/i.test(r.json.error));
    r = await req("/api/github-write", { ...base, repo: "bad repo!" });
    ok("bad repo rejected", r.status === 400);
    r = await req("/api/github-write", { ...base, path: "../escape.js" });
    ok("traversal path rejected", r.status === 400);
    r = await req("/api/github-write", base);
    ok("create file", r.status === 200 && r.json.created === true);
    const put = seen.find((x) => x.method === "PUT");
    ok("token sent to upstream only", put.auth === "Bearer test-token-123" && Buffer.from(put.body.content, "base64").toString() === "console.log(9)" && !put.body.sha);
    r = await req("/api/github-write", { ...base, path: "existing.js", content: "v2" });
    ok("update file", r.status === 200 && r.json.created === false);
    const put2 = seen.filter((x) => x.method === "PUT").pop();
    ok("sha passed on update", put2.body.sha === "abc123");
    r = await req("/api/github-write", { action: "create-issue", confirmed: true, owner: "owner", repo: "repo", title: "Hello", body: "Body", token: "test-token-123" });
    ok("create issue", r.status === 200 && r.json.number === 7);
    const home = await req("/");
    ok("homepage project UI", home.text.includes('id="proj-tool"') && home.text.includes("coding.js") && home.text.includes('id="gh-token"'));
    console.log(`\n${passed} assertions passed`);
  } finally {
    child.kill(); mock.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
