"use strict";
// Nexus AI PWA: service worker, install prompt, share target, local
// notifications for scheduled-task inbox results (opt-in only).
(function initPwa() {
  // Share target: fill composer, never auto-send.
  const params = new URLSearchParams(location.search);
  const shared = [params.get("shared_title"), params.get("shared_text"), params.get("shared_url")]
    .filter(Boolean).join("\n").trim();
  if (shared) {
    const prompt = document.getElementById("prompt");
    if (prompt && !prompt.value) {
      prompt.value = shared.slice(0, 8000);
      prompt.dispatchEvent(new Event("input", { bubbles: true }));
      prompt.focus();
    }
    history.replaceState(null, "", location.pathname + location.hash);
  }

  let registration = null;
  // Update flow: never reload while the user may be typing. The new
  // worker waits; we show an "Update ready" banner and only activate +
  // reload after the user confirms. Dismissing defers to next visit.
  // (Cache version lives only in sw.js SHELL_VERSION.)
  let updateConfirmed = false;
  function userIsTyping() {
    const el = document.activeElement;
    if (el && (el.tagName === "TEXTAREA" || el.tagName === "INPUT" || el.isContentEditable)) return true;
    const prompt = document.getElementById("prompt");
    return Boolean(prompt && prompt.value && prompt.value.trim());
  }
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((reg) => {
      registration = reg;
      reg.addEventListener("updatefound", () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) {
            banner(userIsTyping() ? "Update ready — reload when you finish typing" : "Update ready", "Reload", () => {
              updateConfirmed = true;
              worker.postMessage({ type: "SKIP_WAITING" });
            }, true);
          }
        });
      });
    }).catch(() => {});
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloaded || !updateConfirmed) return; // first install / unconfirmed: no reload
      reloaded = true; location.reload();
    });
  }

  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const dismissed = () => { try { return localStorage.getItem("nexus-install-dismissed") === "1"; } catch { return false; } };
  function banner(text, actionLabel, onAction, force) {
    // Update banners (force) ignore install-banner dismissal/standalone:
    // an installed app still needs its update prompt.
    if (!force && (standalone || dismissed())) return;
    if (document.getElementById("pwa-install-banner")) return;
    const bar = document.createElement("div");
    bar.id = "pwa-install-banner";
    bar.className = "pwa-banner";
    const span = document.createElement("span"); span.textContent = text;
    bar.appendChild(span);
    if (actionLabel) {
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "pwa-banner-action"; btn.textContent = actionLabel;
      btn.addEventListener("click", () => { onAction(); bar.remove(); });
      bar.appendChild(btn);
    }
    const close = document.createElement("button");
    close.type = "button"; close.className = "pwa-banner-close"; close.textContent = "✕";
    close.setAttribute("aria-label", "Dismiss install hint");
    close.addEventListener("click", () => {
      if (!force) { try { localStorage.setItem("nexus-install-dismissed", "1"); } catch {} }
      bar.remove();
    });
    bar.appendChild(close);
    document.body.appendChild(bar);
  }
  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    banner("Install Nexus AI on your phone", "Install", async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice.catch(() => {});
      deferredPrompt = null;
    });
  });
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isIos && !standalone) {
    banner("Install Nexus AI: tap Share, then Add to Home Screen", null, null);
  }

  // Local notifications (no push server): opt-in button + inbox polling
  // while the app is open or backgrounded.
  async function notify(title, body) {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    try {
      const reg = registration || await navigator.serviceWorker.ready;
      await reg.showNotification(title, { body, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", tag: "nexus-schedule" });
    } catch { try { new Notification(title, { body, icon: "/icons/icon-192.png" }); } catch {} }
  }
  window.NexusPWA = { notify };
  const seenKey = "nexus-inbox-seen";
  async function pollInbox() {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    try {
      const r = await fetch("/api/schedules", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": document.cookie.match(/nexus_csrf=([^;]+)/)?.[1] || "" }, body: JSON.stringify({ action: "list" }) });
      if (!r.ok) return;
      const data = await r.json().catch(() => ({}));
      const inbox = Array.isArray(data.inbox) ? data.inbox : [];
      let seen = [];
      try { seen = JSON.parse(localStorage.getItem(seenKey) || "[]"); } catch {}
      const fresh = inbox.filter((x) => x && x.id && !x.read && !seen.includes(x.id));
      if (fresh.length && seen.length) {
        await notify("Nexus AI — scheduled result ready", String(fresh[0].title || fresh[0].prompt || "A scheduled task finished.").slice(0, 120));
      }
      try { localStorage.setItem(seenKey, JSON.stringify(inbox.map((x) => x.id).filter(Boolean).slice(-50))); } catch {}
    } catch {}
  }
  const optIn = document.getElementById("pwa-notify-optin");
  if (optIn) {
    const sync = () => {
      if (!("Notification" in window)) { optIn.textContent = "Notifications not supported here"; optIn.disabled = true; return; }
      optIn.textContent = Notification.permission === "granted" ? "Notifications on ✓" : "Enable result notifications";
      optIn.disabled = Notification.permission === "granted";
    };
    sync();
    optIn.addEventListener("click", async () => {
      try { await Notification.requestPermission(); } catch {}
      sync(); pollInbox();
    });
  }
  setInterval(pollInbox, 60000);
})();
