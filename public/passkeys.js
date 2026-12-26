"use strict";
/* Sahbi AI passkeys (WebAuthn) UI. Loaded after app.js/tools.js; shares
   their globals (els, apiFetch, csrfToken, loadAccount, accountData).
   Sign-in is usernameless/discoverable; enrollment and removal require
   the current password (plus an MFA/recovery code when MFA is on),
   entered in the account-controls fields. */
(function initPasskeys() {
  var loginBtn = document.getElementById("auth-passkey-login");
  var addBtn = document.getElementById("account-passkey-add");
  var listEl = document.getElementById("account-passkey-list");
  if (!loginBtn && !addBtn) return;
  var supported = Boolean(window.PublicKeyCredential && navigator.credentials &&
    typeof navigator.credentials.create === "function" &&
    typeof navigator.credentials.get === "function");

  function b64urlToBytes(value) {
    var padded = String(value).replace(/-/g, "+").replace(/_/g, "/");
    while (padded.length % 4) padded += "=";
    var raw = atob(padded);
    var bytes = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }
  function bytesToB64url(buffer) {
    var bytes = new Uint8Array(buffer);
    var raw = "";
    for (var i = 0; i < bytes.length; i += 0x8000) {
      raw += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function status(message) { if (els && els.authStatus) els.authStatus.textContent = message; }
  async function post(path, body) {
    var response = await apiFetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
    });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(data.error || "Passkey request failed. Try again.");
    if (data.csrfToken) csrfToken = data.csrfToken;
    return data;
  }
  function friendlyError(err) {
    if (err && (err.name === "NotAllowedError" || err.name === "AbortError")) {
      return "Passkey prompt was cancelled or timed out. Try again.";
    }
    if (err && err.name === "InvalidStateError") {
      return "This device already has a passkey for Sahbi AI.";
    }
    if (err && err.name === "NotSupportedError") {
      return "This browser/device does not support passkeys here. Use your password instead.";
    }
    return (err && err.message) || "Passkey failed. Try again or use your password.";
  }
  function accountFields() {
    var current = document.getElementById("account-current-password");
    var code = document.getElementById("account-mfa-code");
    return { password: current ? current.value : "", code: code ? code.value : "" };
  }
  function clearAccountFields() {
    var current = document.getElementById("account-current-password");
    var code = document.getElementById("account-mfa-code");
    if (current) current.value = "";
    if (code) code.value = "";
  }

  function renderList(passkeys) {
    if (!listEl) return;
    listEl.textContent = "";
    (passkeys || []).forEach(function (p) {
      var row = document.createElement("div");
      row.className = "passkey-row";
      var label = document.createElement("span");
      var created = p.createdAt ? String(p.createdAt).slice(0, 10) : "";
      label.textContent = p.name + (created ? " · " + created : "") + (p.backedUp ? " · synced" : "");
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ghost-btn";
      remove.textContent = "Remove passkey";
      remove.addEventListener("click", function () { removePasskey(p); });
      row.appendChild(label);
      row.appendChild(remove);
      listEl.appendChild(row);
    });
  }
  async function refreshList() {
    var controls = document.getElementById("account-controls");
    if (!listEl || !controls || controls.hidden) { renderList([]); return; }
    try {
      var data = await post("/api/account", { action: "passkey-list" });
      renderList(data.passkeys || []);
    } catch { /* list is best-effort; actions still work */ }
  }
  // loadAccount() in app.js refreshes accountData; observe its result by
  // wrapping: after every load, refresh the passkey list.
  if (typeof window.loadAccount === "function" && !window.__sahbiPasskeyHook) {
    window.__sahbiPasskeyHook = true;
    var originalLoadAccount = window.loadAccount;
    window.loadAccount = async function () {
      var result = await originalLoadAccount.apply(this, arguments);
      refreshList();
      return result;
    };
  }

  async function removePasskey(p) {
    if (!window.confirm("Remove this passkey? You will no longer be able to sign in with it.")) return;
    status("Working…");
    try {
      var fields = accountFields();
      var data = await post("/api/account", {
        action: "passkey-remove", passkeyId: p.id,
        password: fields.password, code: fields.code,
      });
      clearAccountFields();
      renderList(data.passkeys || []);
      status(data.message || "Passkey removed.");
      await loadAccount();
    } catch (err) { status(friendlyError(err)); }
  }

  if (addBtn) addBtn.addEventListener("click", async function () {
    var controlsEl = document.getElementById("account-controls");
  if (controlsEl && typeof MutationObserver === "function") {
    new MutationObserver(function () { if (!controlsEl.hidden) refreshList(); })
      .observe(controlsEl, { attributes: true, attributeFilter: ["hidden"] });
  }
  if (!supported) { status("This browser/device does not support passkeys here. Use your password instead."); return; }
    status("Working…");
    try {
      var fields = accountFields();
      var options = await post("/api/auth/passkey/register-options", { password: fields.password });
      var publicKey = options.publicKey;
      publicKey.challenge = b64urlToBytes(publicKey.challenge);
      publicKey.user.id = b64urlToBytes(publicKey.user.id);
      publicKey.excludeCredentials = (publicKey.excludeCredentials || []).map(function (c) {
        return { type: c.type, id: b64urlToBytes(c.id) };
      });
      var credential = await navigator.credentials.create({ publicKey: publicKey });
      if (!credential) throw new Error("Passkey creation was cancelled.");
      var transports = [];
      try {
        if (typeof credential.response.getTransports === "function") transports = credential.response.getTransports() || [];
      } catch { transports = []; }
      var data = await post("/api/auth/passkey/register-verify", {
        challengeId: options.challengeId,
        password: fields.password, code: fields.code,
        credential: {
          id: credential.id, type: credential.type,
          response: {
            clientDataJSON: bytesToB64url(credential.response.clientDataJSON),
            attestationObject: bytesToB64url(credential.response.attestationObject),
            transports: transports,
          },
        },
      });
      clearAccountFields();
      renderList(data.passkeys || []);
      status(data.message || "Passkey added. You can now sign in with it.");
      await loadAccount();
    } catch (err) { status(friendlyError(err)); }
  });

  if (loginBtn) loginBtn.addEventListener("click", async function () {
    var controlsEl = document.getElementById("account-controls");
  if (controlsEl && typeof MutationObserver === "function") {
    new MutationObserver(function () { if (!controlsEl.hidden) refreshList(); })
      .observe(controlsEl, { attributes: true, attributeFilter: ["hidden"] });
  }
  if (!supported) { status("This browser/device does not support passkeys here. Use your password instead."); return; }
    status("Working…");
    try {
      var options = await post("/api/auth/passkey/login-options", {});
      var publicKey = options.publicKey;
      publicKey.challenge = b64urlToBytes(publicKey.challenge);
      var credential = await navigator.credentials.get({ publicKey: publicKey });
      if (!credential) throw new Error("Passkey sign-in was cancelled.");
      await post("/api/auth/passkey/login-verify", {
        challengeId: options.challengeId,
        credential: {
          id: credential.id, type: credential.type,
          response: {
            clientDataJSON: bytesToB64url(credential.response.clientDataJSON),
            authenticatorData: bytesToB64url(credential.response.authenticatorData),
            signature: bytesToB64url(credential.response.signature),
            userHandle: credential.response.userHandle ? bytesToB64url(credential.response.userHandle) : null,
          },
        },
      });
      status("Done ✓");
      await loadAccount();
    } catch (err) { status(friendlyError(err)); }
  });

  var controlsEl = document.getElementById("account-controls");
  if (controlsEl && typeof MutationObserver === "function") {
    new MutationObserver(function () { if (!controlsEl.hidden) refreshList(); })
      .observe(controlsEl, { attributes: true, attributeFilter: ["hidden"] });
  }
  if (!supported) {
    [loginBtn, addBtn].forEach(function (btn) { if (btn) btn.hidden = true; });
  }
  refreshList();
})();
