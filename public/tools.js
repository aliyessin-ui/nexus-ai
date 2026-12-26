"use strict";
// Sahbi AI tools module: Engineering Skills picker + account controls.
// Loaded after app.js; shares its globals (els, apiFetch, csrfToken,
// connectorsData, loadAccount, fillComposer).

function populateEngineeringSkills() {
  const select = document.getElementById("engineering-skill");
  const entry = connectorsData && (connectorsData.connectors || []).find((c) => c.id === "engineering-skills");
  if (!select || !entry || !Array.isArray(entry.skills) || !entry.skills.length) return;
  select.textContent = "";
  for (const category of ["engineering", "productivity"]) {
    const group = document.createElement("optgroup");
    group.label = category === "engineering" ? "Engineering" : "Productivity";
    entry.skills.filter((skill) => skill.category === category).forEach((skill) => {
      const option = document.createElement("option");
      option.value = skill.command;
      option.textContent = skill.command;
      option.title = skill.description || "";
      group.appendChild(option);
    });
    select.appendChild(group);
  }
}
(function initEngineeringSkills() {
  const select = document.getElementById("engineering-skill");
  const button = document.getElementById("engineering-skill-use");
  if (!select || !button) return;
  button.addEventListener("click", () => {
    const command = select.value || "/ask-matt";
    const closeBtn = document.getElementById("drawer-close");
    if (closeBtn) closeBtn.click();
    setTimeout(() => fillComposer("coding", command + " "), 60);
  });
})();

if (typeof connectorsData !== "undefined" && connectorsData) populateEngineeringSkills();

(function initAccountControls() {
  const box = document.getElementById("account-controls");
  if (!box) return;
  const current = document.getElementById("account-current-password");
  const next = document.getElementById("account-new-password");
  async function accountAction(action, extra) {
    els.authStatus.textContent = "Working…";
    try {
      const response = await apiFetch("/api/account", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, password: current.value, newPassword: next.value, code: (document.getElementById("account-mfa-code") || {}).value || "", ...(extra || {}) }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Account action failed.");
      if (data.csrfToken) csrfToken = data.csrfToken;
      current.value = ""; next.value = ""; const mfaCodeEl = document.getElementById("account-mfa-code"); if (mfaCodeEl) mfaCodeEl.value = "";
      if (action === "export") {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "sahbi-ai-account-export.json";
        link.click();
        URL.revokeObjectURL(link.href);
        els.authStatus.textContent = "Export downloaded ✓";
      } else if (action === "delete") {
        els.authStatus.textContent = "Account deleted.";
        await loadAccount();
      } else if (data.secret) {
        els.authStatus.textContent = `${data.message} Secret: ${data.secret}`;
      } else if (data.recoveryCodes) {
        els.authStatus.textContent = `${data.message} ${data.recoveryCodes.join(" ")}`;
        const w = document.getElementById("account-mfa-recovery-warning"); if (w) w.hidden = true;
      } else {
        els.authStatus.textContent = data.message || "Done ✓";
      }
    } catch (err) { els.authStatus.textContent = err.message; }
  }
  document.getElementById("account-change-password").addEventListener("click", () => accountAction("change-password"));
  document.getElementById("account-revoke-sessions").addEventListener("click", () => accountAction("revoke-sessions"));
  document.getElementById("account-export").addEventListener("click", () => accountAction("export"));
  document.getElementById("account-mfa-setup").addEventListener("click", () => accountAction("mfa-setup"));
  document.getElementById("account-mfa-enable").addEventListener("click", () => accountAction("mfa-enable"));
  document.getElementById("account-mfa-disable").addEventListener("click", () => accountAction("mfa-disable"));
  document.getElementById("account-mfa-regenerate-recovery").addEventListener("click", () => accountAction("mfa-regenerate-recovery-codes"));
  document.getElementById("account-delete").addEventListener("click", () => {
    if (window.confirm("Delete your Sahbi AI account and its saved data? This cannot be undone.")) accountAction("delete");
  });
})();

(function initEmailLinks() {
  const params = new URLSearchParams(location.search);
  const verify = params.get("verify");
  const reset = params.get("reset");
  async function post(path, body) {
    const response = await apiFetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: response.ok, data: await response.json().catch(() => ({})) };
  }
  if (verify) {
    post("/api/auth/verify-email", { token: verify }).then(({ ok, data }) => {
      els.authStatus.textContent = data.message || data.error || (ok ? "Email verified." : "Verification failed.");
      history.replaceState(null, "", location.pathname);
    });
  }
  if (reset) {
    const password = window.prompt("Enter your new password (at least 10 characters):");
    if (password) {
      post("/api/auth/password-reset", { token: reset, password }).then(({ data }) => {
        els.authStatus.textContent = data.message || data.error || "Password reset failed.";
        history.replaceState(null, "", location.pathname);
      });
    }
  }
  const resetBtn = document.getElementById("auth-reset-request");
  if (resetBtn) resetBtn.addEventListener("click", async () => {
    const { data } = await post("/api/auth/password-reset-request", { email: els.authEmail.value.trim(), captchaToken: window.SahbiCaptcha ? window.SahbiCaptcha.token() : "" });
    if (window.SahbiCaptcha) window.SahbiCaptcha.reset();
    els.authStatus.textContent = data.message || data.error || "Done.";
  });
  const resendBtn = document.getElementById("auth-resend-verification");
  if (resendBtn) resendBtn.addEventListener("click", async () => {
    const { data } = await post("/api/auth/resend-verification", { email: els.authEmail.value.trim(), captchaToken: window.SahbiCaptcha ? window.SahbiCaptcha.token() : "" });
    if (window.SahbiCaptcha) window.SahbiCaptcha.reset();
    els.authStatus.textContent = data.message || data.error || "Done.";
  });
})();
