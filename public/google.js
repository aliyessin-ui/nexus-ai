"use strict";
/* Nexus Gmail + Google Calendar panel. Each user connects their OWN
   Google account (OAuth); tokens stay on the server, encrypted, and are
   never shown here. Sends/event creation always confirm first. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  if (!$("google-tool")) return;
  var status = null;
  function say(msg) { $("google-status").textContent = msg; }
  async function ensureCsrf() {
    try {
      var r = await apiFetch("/api/me");
      var d = await r.json().catch(function () { return {}; });
      if (d.csrfToken) csrfToken = d.csrfToken;
    } catch (e) { /* status call below reports problems */ }
  }
  async function action(payload) {
    await ensureCsrf();
    var res = await apiFetch("/api/google/action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(data.error || ("Request failed (HTTP " + res.status + ")."));
    return data;
  }
  function render() {
    var connect = $("google-connect"), disconnect = $("google-disconnect");
    if (!status) { say("Checking…"); return; }
    if (!status.configured) {
      say("Not set up on this server yet — the operator must add a Google OAuth app (GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET). No Google data is accessed.");
      connect.disabled = true; disconnect.hidden = true; return;
    }
    connect.disabled = false;
    if (!status.authenticated) {
      say("Log in to Nexus first, then connect your Google account.");
      disconnect.hidden = true; return;
    }
    if (status.connected) {
      say("Connected" + (status.email ? " as " + status.email : "") + " ✓");
      connect.textContent = "Reconnect Google";
      disconnect.hidden = false;
    } else {
      say("Not connected. Connect your own Google account to use Gmail + Calendar here.");
      connect.textContent = "Connect Google";
      disconnect.hidden = true;
    }
  }
  async function loadStatus() {
    try {
      var res = await apiFetch("/api/google/status");
      status = await res.json();
    } catch (e) { status = null; say("Could not check Google status."); return; }
    render();
  }
  function line(parent, text, strong) {
    var p = document.createElement("p");
    p.className = "connector-hint";
    if (strong) { var b = document.createElement("strong"); b.textContent = text; p.appendChild(b); }
    else p.textContent = text;
    parent.appendChild(p);
    return p;
  }
  $("google-connect").addEventListener("click", function () {
    if (status && !status.authenticated) { say("Log in to Nexus first, then connect Google."); return; }
    window.location.href = "/api/google/connect";
  });
  $("google-disconnect").addEventListener("click", async function () {
    if (!window.confirm("Disconnect Google from Nexus? Access is revoked at Google and the stored connection is deleted.")) return;
    try {
      await ensureCsrf();
      var res = await apiFetch("/api/google/disconnect", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || "Disconnect failed.");
      status = data; render();
      say("Disconnected ✓" + (data.revoked ? " Access revoked at Google." : ""));
    } catch (e) { say(e.message); }
  });
  var include = $("google-include");
  include.checked = localStorage.getItem("nexus-include-google") === "1";
  include.addEventListener("change", function () {
    localStorage.setItem("nexus-include-google", include.checked ? "1" : "0");
  });
  $("google-gmail-list").addEventListener("click", async function () {
    var box = $("google-gmail-results"); box.textContent = ""; $("google-gmail-text").textContent = "";
    try {
      var data = await action({ action: "gmail-list", query: $("google-gmail-query").value.trim(), maxResults: 10 });
      if (!data.messages.length) { line(box, "No messages found."); return; }
      data.messages.forEach(function (m) {
        var p = line(box, (m.unread ? "● " : "") + m.subject + " — " + m.from);
        var btn = document.createElement("button");
        btn.type = "button"; btn.className = "ghost-btn"; btn.textContent = "Read";
        btn.addEventListener("click", async function () {
          try {
            var d = await action({ action: "gmail-read", id: m.id });
            $("google-gmail-text").textContent = d.message.subject + "\nFrom: " + d.message.from + "\n\n" + d.message.text;
          } catch (e) { say(e.message); }
        });
        p.appendChild(document.createTextNode(" "));
        p.appendChild(btn);
        if (m.snippet) line(box, m.snippet);
      });
    } catch (e) { say(e.message); }
  });
  $("google-send").addEventListener("click", async function () {
    var to = $("google-send-to").value.trim();
    var subject = $("google-send-subject").value.trim();
    var text = $("google-send-text").value;
    if (!to || !subject || !text.trim()) { say("Fill recipient, subject, and message first."); return; }
    if (!window.confirm("Send this email now?\n\nTo: " + to + "\nSubject: " + subject)) return;
    try {
      await action({ action: "gmail-send", confirmed: true, to: to, subject: subject, text: text });
      say("Email sent to " + to + " ✓");
      $("google-send-text").value = "";
    } catch (e) { say(e.message); }
  });
  $("google-cal-list").addEventListener("click", async function () {
    var box = $("google-cal-results"); box.textContent = "";
    try {
      var data = await action({ action: "calendar-list", maxResults: 10 });
      if (!data.events.length) { line(box, "No upcoming events."); return; }
      data.events.forEach(function (e) {
        var when = e.start ? new Date(e.start).toLocaleString() : "";
        line(box, when + " — " + e.summary + (e.location ? " @ " + e.location : ""));
      });
    } catch (e) { say(e.message); }
  });
  $("google-event-create").addEventListener("click", async function () {
    var title = $("google-event-title").value.trim();
    var start = $("google-event-start").value, end = $("google-event-end").value;
    if (!title || !start || !end) { say("Fill event title, start, and end first."); return; }
    if (!window.confirm("Create this calendar event?\n\n" + title + "\n" + new Date(start).toLocaleString() + " → " + new Date(end).toLocaleString())) return;
    try {
      var data = await action({
        action: "calendar-create", confirmed: true, summary: title,
        start: new Date(start).toISOString(), end: new Date(end).toISOString(),
        location: $("google-event-location").value.trim(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "",
      });
      say("Event created: " + data.event.summary + " ✓");
    } catch (e) { say(e.message); }
  });
  // OAuth return: /?google=connected|denied|state-mismatch|...
  var params = new URLSearchParams(window.location.search);
  var outcome = params.get("google");
  if (outcome) {
    params.delete("google");
    var clean = window.location.pathname + (params.toString() ? "?" + params.toString() : "") + window.location.hash;
    window.history.replaceState(null, "", clean);
    var messages = {
      connected: "Google connected ✓",
      denied: "Google connection cancelled — nothing was connected.",
      "state-mismatch": "Google connection failed a security check. Try connecting again.",
      "no-refresh-token": "Google did not return a refresh token. Remove Nexus from your Google account permissions, then connect again.",
      error: "Google connection failed. Try again.",
    };
    loadStatus().then(function () { if (messages[outcome]) say(messages[outcome]); });
  } else {
    loadStatus();
  }
})();
