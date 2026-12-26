"use strict";
// Cloudflare Turnstile widget for the auth box. Loaded after app.js;
// shares its globals (apiFetch). The widget script is fetched from
// Cloudflare ONLY when the server reports CAPTCHA configured
// (GET /api/captcha); otherwise nothing is loaded and the auth box is
// unchanged. Tokens are single-use: callers reset() after every attempt.
window.SahbiCaptcha = (function () {
  var widgetId = null;
  var token = "";
  var configured = false;
  var container = document.getElementById("auth-captcha");
  var fallback = document.getElementById("auth-captcha-fallback");

  function showFallback() {
    if (!configured) return;
    if (container) container.hidden = true;
    if (fallback) fallback.hidden = false;
  }

  function render(siteKey) {
    if (!container || !window.turnstile) { showFallback(); return; }
    container.hidden = false;
    if (fallback) fallback.hidden = true;
    try {
      widgetId = window.turnstile.render(container, {
        sitekey: siteKey,
        theme: "auto",
        size: "flexible",
        language: "auto",
        callback: function (value) { token = value || ""; },
        "expired-callback": function () { token = ""; },
        "error-callback": function () { token = ""; showFallback(); },
      });
    } catch (err) {
      showFallback();
    }
  }

  function init() {
    if (!container || typeof apiFetch !== "function") return;
    apiFetch("/api/captcha")
      .then(function (res) { return res.json().catch(function () { return {}; }); })
      .then(function (data) {
        if (!data || !data.configured || !data.siteKey) return; // off: stay invisible
        configured = true;
        var script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.onload = function () { render(data.siteKey); };
        script.onerror = showFallback;
        document.head.appendChild(script);
        // Blocked/slow script (ad-blocker, offline): tell the user plainly
        // instead of leaving a silent dead button.
        setTimeout(function () { if (widgetId === null) showFallback(); }, 10000);
      })
      .catch(function () { /* server unreachable: leave auth box as-is */ });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  return {
    configured: function () { return configured; },
    token: function () { return token; },
    reset: function () {
      token = "";
      if (widgetId !== null && window.turnstile) {
        try { window.turnstile.reset(widgetId); } catch (err) { /* widget gone */ }
      }
    },
  };
})();
