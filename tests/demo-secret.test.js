"use strict";
// Crypto item 5: no fallback demo secret in production.
// - Production = NODE_ENV=production OR https PUBLIC_BASE_URL; missing
//   or short SESSION_SECRET refuses to start under either signal.
// - No hard-coded fallback string anywhere in server/lib.
// - Development without a secret runs with an ephemeral per-process
//   random demo secret + loud warning.
// - A demo cookie forged with the old public string is rejected
//   (rotated) when a real secret is set; one signed with the real
//   secret is accepted.
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { isProductionEnv, resolveDemoSecret } = require("../lib/session-secret");

let passed = 0;
function ok(name, fn) { fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }

const OLD_PUBLIC = "nex" + "us-demo"; // the removed hard-coded fallback
const REAL_SECRET = "test-session-secret-at-least-32-chars-long";
const root = path.join(__dirname, "..");

// --- unit: production detection -------------------------------------------
ok("production: NODE_ENV=production", () => assert.strictEqual(isProductionEnv({ nodeEnv: "production", publicBaseUrl: "" }), true));
ok("production: https PUBLIC_BASE_URL without NODE_ENV", () => assert.strictEqual(isProductionEnv({ nodeEnv: "test", publicBaseUrl: "https://sahbi.example.test" }), true));
ok("production: malformed https PUBLIC_BASE_URL fails closed", () => assert.strictEqual(isProductionEnv({ nodeEnv: "", publicBaseUrl: "https://exa mple" }), true));
ok("not production: dev / http loopback / unset", () => {
  assert.strictEqual(isProductionEnv({ nodeEnv: "development", publicBaseUrl: "" }), false);
  assert.strictEqual(isProductionEnv({ nodeEnv: "test", publicBaseUrl: "http://127.0.0.1:3000" }), false);
  assert.strictEqual(isProductionEnv({}), false);
});

// --- unit: demo secret resolution ------------------------------------------
ok("prod: missing secret throws, short secret throws", () => {
  assert.throws(() => resolveDemoSecret({ secret: "", production: true }), /required in production/);
  assert.throws(() => resolveDemoSecret({ secret: "too-short", production: true }), /required in production/);
});
ok("dev: missing secret -> ephemeral random + loud warning, never the old string", () => {
  const a = resolveDemoSecret({ secret: "", production: false });
  const b = resolveDemoSecret({ secret: "", production: false });
  assert.strictEqual(a.ephemeral, true);
  assert.ok(a.secret.length >= 32 && a.secret !== OLD_PUBLIC);
  assert.notStrictEqual(a.secret, b.secret);
  assert.ok(/EPHEMERAL/.test(a.warning) && /development only/.test(a.warning));
});
ok("configured secret is used as-is (dev short allowed, prod >=32)", () => {
  assert.strictEqual(resolveDemoSecret({ secret: REAL_SECRET, production: true }).secret, REAL_SECRET);
  assert.strictEqual(resolveDemoSecret({ secret: "dev-short", production: false }).ephemeral, false);
});

// --- source scan: no known fallback string in server/lib -------------------
ok("source: no hard-coded demo fallback string in server.js or lib/", () => {
  const files = [path.join(root, "server.js"), ...fs.readdirSync(path.join(root, "lib")).filter((f) => f.endsWith(".js")).map((f) => path.join(root, "lib", f))];
  for (const f of files) {
    const src = fs.readFileSync(f, "utf8");
    assert.ok(!src.includes(OLD_PUBLIC), `${path.basename(f)} still contains the old fallback string`);
    assert.ok(!/SESSION_SECRET"\)\s*\|\|/.test(src), `${path.basename(f)} still falls back from SESSION_SECRET`);
  }
});

// --- server spawns ----------------------------------------------------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahbi-demo-secret-"));
const port = 3400 + (process.pid % 400);
function spawnServer(extraEnv, dataName) {
  const child = spawn(process.execPath, ["server.js"], {
    cwd: root,
    env: { PATH: process.env.PATH || "", NODE_ENV: "test", PORT: String(port), DATA_FILE: path.join(tmp, dataName), ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (d) => { stderr += d; });
  child.stdout.on("data", () => {});
  return { child, stderr: () => stderr };
}
function waitExit(child, ms = 8000) {
  return new Promise((resolve) => {
    const t = setTimeout(() => { child.kill("SIGKILL"); resolve("timeout"); }, ms);
    child.on("exit", (code) => { clearTimeout(t); resolve(code); });
  });
}
async function waitHealth(child) {
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) throw new Error(`server exited early (${child.exitCode})`);
    try { const r = await fetch(`http://127.0.0.1:${port}/api/health`); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("server did not start");
}
async function meDemoCookie(cookieValue) {
  const headers = cookieValue ? { Cookie: `sahbi_demo=${encodeURIComponent(cookieValue)}` } : {};
  const res = await fetch(`http://127.0.0.1:${port}/api/me`, { headers });
  assert.strictEqual(res.status, 200);
  await res.text();
  const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const line = set.find((x) => x.startsWith("sahbi_demo="));
  return line ? decodeURIComponent(line.split(";")[0].slice("sahbi_demo=".length)) : null;
}
const sign = (sid, secret) => crypto.createHmac("sha256", secret).update(`demo:${sid}`).digest("base64url");

async function expectRefusal(name, extraEnv, dataName) {
  const { child, stderr } = spawnServer(extraEnv, dataName);
  const code = await waitExit(child);
  ok(name, () => {
    assert.strictEqual(code, 1, `expected exit 1, got ${code}; stderr: ${stderr()}`);
    assert.ok(/SESSION_SECRET.*required in production/.test(stderr()), stderr());
  });
}

async function main() {
  await expectRefusal("server: NODE_ENV=production without SESSION_SECRET exits", { NODE_ENV: "production" }, "prod1.json");
  await expectRefusal("server: https PUBLIC_BASE_URL without SESSION_SECRET exits (no NODE_ENV)", { PUBLIC_BASE_URL: "https://sahbi.example.test" }, "prod2.json");
  await expectRefusal("server: https PUBLIC_BASE_URL with short SESSION_SECRET exits", { PUBLIC_BASE_URL: "https://sahbi.example.test", SESSION_SECRET: "too-short" }, "prod3.json");
  await expectRefusal("server: NODE_ENV=production with short SESSION_SECRET exits", { NODE_ENV: "production", SESSION_SECRET: "too-short" }, "prod4.json");

  // Development without a secret: works, loudly warned, signed cookie,
  // forged old-string cookie rotated.
  {
    const { child, stderr } = spawnServer({}, "dev.json");
    try {
      await waitHealth(child);
      ok("server: dev without SESSION_SECRET starts with ephemeral + plaintext warnings", () => {
        assert.ok(/EPHEMERAL/.test(stderr()), stderr());
        assert.ok(/PLAINTEXT/.test(stderr()), stderr());
      });
      const issued = await meDemoCookie(null);
      ok("server: dev demo cookie is signed (id.signature)", () => assert.ok(issued && issued.includes("."), issued));
      const sid = "a".repeat(32);
      const forged = `${sid}.${sign(sid, OLD_PUBLIC)}`;
      const rotated = await meDemoCookie(forged);
      ok("server: dev forged old-string demo cookie is rotated, not trusted", () => assert.ok(rotated && rotated !== forged, rotated));
      const again = await meDemoCookie(issued);
      ok("server: dev valid demo cookie is kept (not rotated)", () => assert.strictEqual(again, null));
    } finally { child.kill("SIGKILL"); }
    await new Promise((r) => setTimeout(r, 300));
  }

  // Real secret set: old-string forgery rejected, real-secret cookie kept.
  {
    const { child, stderr } = spawnServer({ SESSION_SECRET: REAL_SECRET }, "real.json");
    try {
      await waitHealth(child);
      ok("server: with SESSION_SECRET set, no ephemeral warning", () => assert.ok(!/EPHEMERAL/.test(stderr()), stderr()));
      const sid = "b".repeat(32);
      const forged = `${sid}.${sign(sid, OLD_PUBLIC)}`;
      const rotated = await meDemoCookie(forged);
      ok("server: demo cookie forged with old public string rejected when secret set", () => assert.ok(rotated && rotated !== forged, rotated));
      const legit = `${sid}.${sign(sid, REAL_SECRET)}`;
      const kept = await meDemoCookie(legit);
      ok("server: demo cookie signed with the real secret is accepted", () => assert.strictEqual(kept, null));
    } finally { child.kill("SIGKILL"); }
    await new Promise((r) => setTimeout(r, 300));
  }

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\ndemo-secret: ${passed} assertions passed`);
}
main().catch((err) => { console.error(err); process.exit(1); });
