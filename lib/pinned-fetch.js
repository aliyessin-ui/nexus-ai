"use strict";
// DNS-pinned fetch for user-supplied public URLs (RSS, OpenClaw,
// VoiceStudio). Resolves the host, rejects private addresses, then
// connects only to a validated address via a custom lookup, so a
// DNS-rebinding answer between validation and connect cannot steer
// the request to a private/metadata address. TLS SNI/cert checks
// still use the original hostname.
const http = require("node:http");
const https = require("node:https");
const dns = require("node:dns");
const net = require("node:net");
const { isPrivateIp } = require("./ssrf");

function isLoopbackHost(host) {
  return host === "localhost" || host === "::1" ||
    (net.isIPv4(host) && host.startsWith("127.")) ||
    host.endsWith(".localhost");
}

async function fetchPinned(rawUrl, options = {}) {
  const { method = "GET", headers = {}, body, timeoutMs = 30000, maxBytes = 2 * 1024 * 1024, allowLoopback = false } = options;
  const url = new URL(rawUrl);
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  const loopback = isLoopbackHost(host);
  if (loopback && !allowLoopback) throw Object.assign(new Error("Local/private addresses are blocked."), { status: 400 });
  let addresses;
  if (net.isIP(host)) {
    addresses = [{ address: host, family: net.isIPv6(host) ? 6 : 4 }];
  } else {
    addresses = await dns.promises.lookup(host, { all: true }).catch(() => {
      throw Object.assign(new Error("Could not resolve the host."), { status: 502 });
    });
  }
  if (!addresses.length) throw Object.assign(new Error("Could not resolve the host."), { status: 502 });
  if (!(loopback && allowLoopback) && addresses.some((entry) => isPrivateIp(entry.address))) {
    throw Object.assign(new Error("Local/private addresses are blocked."), { status: 400 });
  }
  const pinned = addresses[0];
  const transport = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = transport.request({
      protocol: url.protocol,
      hostname: host,
      port: url.port ? Number(url.port) : (url.protocol === "https:" ? 443 : 80),
      path: url.pathname + url.search,
      method,
      headers,
      servername: net.isIP(host) ? undefined : host,
      lookup: (hostname, opts, callback) => {
        if (opts && opts.all) callback(null, addresses);
        else callback(null, pinned.address, pinned.family);
      },
      timeout: timeoutMs,
    }, (res) => {
      const chunks = [];
      let size = 0;
      res.on("data", (chunk) => {
        size += chunk.length;
        if (size > maxBytes) { req.destroy(); reject(Object.assign(new Error("The upstream service returned a response that was too large."), { status: 502 })); return; }
        chunks.push(chunk);
      });
      res.on("end", () => {
        const buffer = Buffer.concat(chunks);
        const text = buffer.toString("utf8");
        let json = null;
        try { json = JSON.parse(text); } catch {}
        resolve({
          status: res.statusCode,
          ok: res.statusCode >= 200 && res.statusCode < 300,
          headers: { get: (name) => res.headers[String(name).toLowerCase()] || null },
          text, json, buffer,
        });
      });
    });
    req.on("timeout", () => { req.destroy(); reject(Object.assign(new Error("The upstream service took too long to respond. Please try again."), { status: 504 })); });
    req.on("error", (err) => {
      if (err && err.status) reject(err);
      else reject(Object.assign(new Error("Could not reach the upstream service. Check the URL and connection."), { status: 502 }));
    });
    if (body) req.write(body);
    req.end();
  });
}

module.exports = { fetchPinned, isLoopbackHost };
