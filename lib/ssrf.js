"use strict";
// SSRF address classification + public-host/port guards (shared by
// server.js, lib/providers.js and pinned fetch). Extracted verbatim.
const net = require("node:net");
const dns = require("node:dns").promises;
const { httpError } = require("./http-error");

function isPrivateIpv4(a, b, c) {
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 169 && b === 254) ||               // link-local / cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||                 // 192.0.0.0/24 + 192.0.2.0/24 (TEST-NET-1)
    (a === 192 && b === 31) || (a === 192 && b === 52) || (a === 192 && b === 88) ||
    (a === 192 && b === 175) ||
    (a === 198 && (b === 18 || b === 19)) ||  // benchmarking
    (a === 198 && b === 51) ||                // TEST-NET-2
    (a === 203 && b === 0) ||                 // TEST-NET-3
    (a === 100 && b >= 64 && b <= 127) ||     // CGNAT
    a >= 224                                  // multicast + reserved
  );
}
function expandIpv6(ip) {
  let value = ip.toLowerCase().split("%")[0];
  const v4 = value.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const hi = ((Number(v4[1]) << 8) | Number(v4[2])).toString(16);
    const lo = ((Number(v4[3]) << 8) | Number(v4[4])).toString(16);
    value = value.slice(0, v4.index) + hi + ":" + lo;
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  if (halves.length === 1 && head.length !== 8) return null;
  if (head.length + tail.length > 8) return null;
  const groups = [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail];
  const nums = groups.map((g) => parseInt(g || "0", 16));
  return nums.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff) ? null : nums;
}
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b, c] = ip.split(".").map(Number);
    return isPrivateIpv4(a, b, c);
  }
  if (net.isIPv6(ip)) {
    const g = expandIpv6(ip);
    if (!g) return true;
    const embeddedV4 = () => isPrivateIpv4(g[6] >> 8, g[6] & 0xff, g[7] >> 8);
    if (g.every((n) => n === 0)) return true;                       // ::
    if (g.slice(0, 7).every((n) => n === 0) && g[7] === 1) return true; // ::1
    if (g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff) return embeddedV4(); // ::ffff:a.b.c.d (incl. hex form ::ffff:7f00:1)
    if (g[0] === 0x64 && g[1] === 0xff9b) return true;              // NAT64 (embeds IPv4)
    if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true; // 100::/64 discard
    if (g[0] === 0x2001 && g[1] === 0x0000) return true;            // Teredo (embeds IPv4)
    if (g[0] === 0x2001 && g[1] === 0x0db8) return true;            // documentation
    if (g[0] === 0x2002) return true;                               // 6to4 (embeds IPv4)
    if ((g[0] & 0xfe00) === 0xfc00) return true;                    // fc00::/7 unique local
    if ((g[0] & 0xffc0) === 0xfe80) return true;                    // fe80::/10 link-local
    if ((g[0] & 0xff00) === 0xff00) return true;                    // multicast
    return false;
  }
  return true; // unknown format: block
}


// Shared SSRF guard (RSS feeds + OpenClaw BYOK gateway URL): local names
// and private/loopback/link-local/reserved/metadata addresses are blocked,
// including after DNS resolution, so a public name cannot resolve inward.
async function assertHostIsPublic(host, blockedMessage) {
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".home.arpa") || host.endsWith(".onion") || host.endsWith(".home.arpa") || host.endsWith(".onion")) {
    throw httpError(400, blockedMessage);
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw httpError(400, blockedMessage);
    return;
  }
  let addresses;
  try {
    addresses = await dns.lookup(host, { all: true });
  } catch {
    throw httpError(502, "Could not resolve the host.");
  }
  if (!addresses.length || addresses.some((entry) => isPrivateIp(entry.address))) {
    throw httpError(400, blockedMessage);
  }
}

function assertPublicPort(url, label) {
  const port = url.port ? Number(url.port) : 443;
  const blocked = new Set([2375,2376,3306,5432,5672,6379,9200,11211,27017]);
  if ((port < 1024 && port !== 443) || blocked.has(port)) {
    throw httpError(400, `${label} base URL port is blocked. Use a public https URL on port 443 or a normal app port.`);
  }
}

module.exports = { isPrivateIp, assertHostIsPublic, assertPublicPort };

