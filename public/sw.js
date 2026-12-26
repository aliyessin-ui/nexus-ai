"use strict";
// Sahbi AI service worker: app-shell cache, network-first navigations,
// API never cached.
// SINGLE VERSION SOURCE: bump SHELL_VERSION here on any shell change;
// the cache name is derived from it and nothing else hard-codes a
// version (pwa.js deliberately does not duplicate it).
const SHELL_VERSION = "v12";
const CACHE_NAME = `sahbi-shell-${SHELL_VERSION}`;
const SHELL = ["/", "/index.html", "/styles.css", "/app.js", "/tools.js", "/passkeys.js", "/files.js", "/rag.js", "/mcp.js", "/coding.js", "/google.js", "/captcha.js", "/pwa.js", "/i18n.js",
  "/theme-init.js", "/manifest.webmanifest", "/offline.html",
  "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png", "/fennec.webp"];
const SHELL_PATHS = new Set(SHELL);
function isShellNavigation(pathname) {
  return pathname === "/" || pathname === "/index.html";
}
self.addEventListener("install", (event) => {
  // No skipWaiting here: an update must not take over (and reload the
  // page) while the user is typing. pwa.js asks the user first, then
  // posts SKIP_WAITING. First install activates on its own.
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(SHELL)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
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
      // Only the shell itself may be cached as the shell. Legal/404
      // pages must never overwrite "/index.html" (offline home would
      // become the legal page); they are cached under their own path
      // only when they are shell assets, and only on success.
      if (res.ok && isShellNavigation(url.pathname)) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put("/index.html", copy));
      } else if (res.ok && SHELL_PATHS.has(url.pathname)) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(url.pathname, copy));
      }
      return res;
    }).catch(async () => {
      if (isShellNavigation(url.pathname)) {
        return (await caches.match("/index.html")) || caches.match("/offline.html");
      }
      return (await caches.match(url.pathname)) || caches.match("/offline.html");
    }));
    return;
  }
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => {
    const network = fetch(req).then((res) => {
      // Cache shell assets only; arbitrary/404 responses stay uncached.
      if (res.ok && SHELL_PATHS.has(url.pathname)) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, copy));
      }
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
