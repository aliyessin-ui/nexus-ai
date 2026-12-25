"use strict";
// Nexus AI service worker: app-shell cache, network-first navigations,
// API never cached. Bump CACHE_VERSION on shell changes.
const CACHE_VERSION = "nexus-shell-v6";
const SHELL = ["/", "/index.html", "/styles.css", "/app.js", "/tools.js", "/files.js", "/rag.js", "/mcp.js", "/coding.js", "/google.js", "/captcha.js", "/pwa.js",
  "/theme-init.js", "/manifest.webmanifest", "/offline.html",
  "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png", "/fennec.webp"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
  ).then(() => self.clients.claim()));
});
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // API: network only, never cached
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(CACHE_VERSION).then((c) => c.put("/index.html", copy));
      return res;
    }).catch(async () => (await caches.match("/index.html")) || caches.match("/offline.html")));
    return;
  }
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => {
    const network = fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE_VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => hit);
    return hit || network; // stale-while-revalidate for shell assets
  }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const client of list) { if ("focus" in client) return client.focus(); }
    return clients.openWindow("/");
  }));
});
