"use strict";
const http = require("node:http");
const { fetchPinned } = require("../lib/pinned-fetch");
const { isPrivateIp } = require("../lib/ssrf");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
async function main() {
  ok(isPrivateIp("127.0.0.1") && isPrivateIp("10.0.0.5") && isPrivateIp("169.254.169.254") && isPrivateIp("::ffff:127.0.0.1"), "private/metadata IPs classified");
  ok(!isPrivateIp("8.8.8.8") && !isPrivateIp("1.1.1.1"), "public IPs allowed");
  const server = http.createServer((req, res) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ ok: true })); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  try {
    let blocked = false;
    try { await fetchPinned(`http://127.0.0.1:${port}/`); } catch { blocked = true; }
    ok(blocked, "loopback blocked without allowLoopback");
    const res = await fetchPinned(`http://127.0.0.1:${port}/`, { allowLoopback: true });
    ok(res.ok && res.json.ok === true, "pinned fetch works when loopback explicitly allowed");
    let blockedPrivate = false;
    try { await fetchPinned("http://10.0.0.5/"); } catch { blockedPrivate = true; }
    ok(blockedPrivate, "private IP blocked");
  } finally { server.close(); }
  console.log(`\n${passed} assertions passed`);
}
main().catch((err) => { console.error(err); process.exit(1); });
