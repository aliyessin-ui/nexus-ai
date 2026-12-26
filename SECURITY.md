# Security Policy

## Reporting a vulnerability

If you find a security issue in Sahbi AI, please report it privately instead
of opening a public issue with exploit details. Use GitHub's private
vulnerability reporting for this repository if it is enabled
(**Security → Report a vulnerability**), and include:

- What the issue is and where it is (file/route)
- Steps to reproduce it
- What an attacker could do with it

Please do not include real API keys or personal data in a report.

## What the app does

- **Headers on every response:** a strict Content-Security-Policy
  (`default-src 'self'`, `script-src 'self'`, `style-src 'self'`,
  `connect-src 'self'`, `object-src 'none'`, `base-uri 'self'`,
  `form-action 'self'`, `frame-ancestors 'none'`;
  `img-src 'self' data: https:` — `data:` for the inline fennec/favicon/CSS
  art, `https:` only for provider-hosted generated-image URLs),
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
  `X-Frame-Options: DENY`, a restrictive `Permissions-Policy`,
  Cross-Origin-Opener/Resource-Policy `same-origin`, and HSTS when the
  request is HTTPS or `NODE_ENV=production` (behind a TLS proxy).
  API/auth responses are `Cache-Control: no-store`.
- **XSS:** the client renders all user/model/tool data with `textContent`
  (no `innerHTML` sinks), whitelists link schemes to http/https and image
  sources to https or `data:image/...;base64`, and the CSP blocks inline
  scripts as a second layer.
- **CSRF:** every state-changing endpoint (register, login, logout, chat,
  double-submit `X-CSRF-Token` header matching the CSRF cookie
  (timing-safe compare), plus Origin / Sec-Fetch-Site checks when the
  browser sends them. The CSRF token is rotated on register/login/logout.
  Cookies are `SameSite=Strict`; the session cookie is also `HttpOnly`
  and `Secure` in production / behind HTTPS / with `COOKIE_SECURE=true`.
- **Accounts:** passwords are hashed with scrypt; session tokens are
  random, hashed at rest, and revoked on logout (a prior session is
  revoked on login/register). Sessions expire after 7 days idle
  (`lastSeenAt`, persisted at most hourly) and after 30 days absolute
  regardless of activity; the session id rotates (old id invalid, other
  sessions revoked) on MFA enable/disable/recovery-code regeneration
  and on password change, without extending the absolute cap. The
  Google OAuth state cookie is the one `SameSite=Lax` exception, so it
  survives Google's cross-site top-level callback; the session cookie
  stays `Strict` and is not needed on that callback. Login errors are generic and unknown
  emails run the same scrypt check against a dummy hash, and duplicate
  registration returns a generic error, so responses do not reveal
  whether an email is registered. Passwords must be 10–200 characters
  and not a common password or the email address itself.
- **Email verification & password reset (env-gated):** when
  `RESEND_API_KEY` + `EMAIL_FROM` + a valid `PUBLIC_BASE_URL` https
  origin are set, registration sends a verification link (24 h) and
  password reset sends a reset link (1 h); tokens are random, hashed at
  rest, single-use, and links are built only from `PUBLIC_BASE_URL`,
  never from the request `Host` header (unset/invalid `PUBLIC_BASE_URL`
  fails closed: no token minted, no mail sent). Reset revokes existing
  sessions. Without that configuration, accounts are created unverified
  and there is no in-app recovery. With Resend's default sender, mail
  only reaches the Resend account owner until a custom domain is
  verified (see README).
- **Passkeys / WebAuthn:** optional passwordless sign-in alongside
  password + TOTP (`lib/webauthn.js`, zero dependencies: hand-rolled
  bounds-checked CBOR/COSE parsing, ES256 + RS256 verification via
  `node:crypto`). Attestation `none` and `packed` (self; basic x5c
  leaf signature checked, no FIDO MDS/trust-chain validation because
  attestation `none` is requested) are accepted, everything else is
  rejected. Login is usernameless/discoverable (no `allowCredentials`,
  so credential IDs are never exposed for an email address) and
  requires user verification (fingerprint/face/PIN), so a passkey
  login satisfies MFA and does not also demand a TOTP code.
  Challenges are 256-bit, single-use, expire in 5 minutes, and are
  bound to the session (registration) or CSRF cookie + client IP
  (login); RP ID and origin come only from a validated
  `PUBLIC_BASE_URL` (plain-http `localhost` in development only,
  never the `Host` header in production — passkeys fail closed with
  503 when unconfigured). Origin, RP ID hash, challenge and signature
  are all verified; a non-advancing authenticator sign counter is
  treated as a possible cloned authenticator (login rejected, the
  credential flagged). Adding or removing a passkey requires the
  current password plus an MFA/recovery code when MFA is enabled,
  rotates the session (other sessions revoked), and is capped at 10
  passkeys per account. Only credential *public* keys are stored (in
  the encrypted-at-rest store, indexed by SHA-256 of the credential
  ID); account export strips them. Password + TOTP remain available
  as fallback, and password reset does not remove passkeys.
- **MFA (TOTP):** users can enable authenticator-app MFA with one-time
  recovery codes: 8 single-use codes of 80 bits each (grouped
  base32), stored only as HMAC-SHA256 under a pepper HKDF-derived
  from `SESSION_SECRET` (dedicated info string), so a leaked store
  cannot be brute-forced offline. Legacy codes (48-bit, unsalted
  SHA-256) still verify once until regenerated; the account status
  flags them and the UI prompts regeneration, which replaces all
  codes. The TOTP secret is stored
  AES-256-GCM-encrypted with a key derived from `SESSION_SECRET`
  (≥32 characters required); login then requires a 6-digit code or a
  recovery code. MFA is opt-in per account, not enforced.
- **Store encryption at rest:** the whole account store (emails, memory
  notes, workflows, schedules, sessions, usage — everything) is stored
  as one AES-256-GCM envelope (`sahbi-store:v1:<key-id>:iv:tag:ct`,
  random IV per save, key id bound into the AAD), in both the JSON file
  adapter (primary, fallback and `.bak` copies) and the SQLite adapter
  (the whole-state row). The key is HKDF-SHA256-derived from
  `SESSION_SECRET` with the dedicated info string `sahbi-store-v1`,
  separate from the per-secret keys. A legacy plaintext store migrates
  automatically on first load (re-saved encrypted; plaintext
  backup/fallback/JSON copies overwritten encrypted or removed; SQLite
  WAL checkpointed and vacuumed). Tampering, an unknown key id, or a
  wrong/missing secret **fails closed**: the server refuses to start
  and leaves the store untouched — it never quarantines-and-starts-empty
  over existing accounts. Production — `NODE_ENV=production` **or** an https
  `PUBLIC_BASE_URL` — without a `SESSION_SECRET` of at least 32
  characters refuses to start rather than write user data in plaintext
  or sign demo identity with a fallback; development without a secret
  runs in plaintext with a loud warning (an already-encrypted store
  still fails closed). The per-user account **export** is deliberately still
  readable JSON — it is the user's own data, returned only to them.
  Losing `SESSION_SECRET` (and `SESSION_SECRET_OLD`) means the store
  cannot be decrypted: back the secret up like a database password.
- **No fallback demo secret:** demo cookie HMAC and demo quota
  fingerprinting are keyed by `SESSION_SECRET`; there is no hard-coded
  fallback string anywhere (CSRF/session tokens are random, MFA/webhook
  HMACs use guarded env secrets). Production (as defined above)
  without a >=32-character secret refuses to start. Development
  without a secret signs demo cookies with an ephemeral per-process
  random secret and a loud warning — demo identity resets on restart,
  and the ephemeral secret is never used for store/per-secret
  encryption. A demo cookie forged with the old public fallback string
  is rejected/rotated.
- **Rotating `SESSION_SECRET`:** the store envelope and stored per-user secrets (MFA TOTP
  secrets, the automation provider key, Google refresh token and PKCE verifier) are AES-256-GCM
  ciphertexts (`v2:<key-id>:…`, key derived from `SESSION_SECRET` via
  HKDF; the key id is a short fingerprint of the derived key, not the
  secret). To rotate without breaking them: set `SESSION_SECRET_OLD` to
  the previous secret and `SESSION_SECRET` to the new one (both at
  least 32 characters in production), then deploy. The old secret is
  accepted for decryption only; the store is re-encrypted under the
  new key on the first load after rotation, and each stored secret is
  re-encrypted under the new key the next time it is used (legacy `v1` ciphertexts
  upgrade the same way). Once every secret has been used or re-saved,
  remove `SESSION_SECRET_OLD` and redeploy. Do **not** just replace
  `SESSION_SECRET` on its own: secrets that have not been re-encrypted
  then cannot be decrypted (MFA recovery codes peppered under the
  old secret also stop verifying once `SESSION_SECRET_OLD` is
  removed, unless regenerated first — the UI flags them outdated
  during rotation; legacy pre-pepper codes keep working until
  regenerated; other secrets must be re-entered / Google
  reconnected). Tampered
  ciphertexts and unknown key ids fail closed. Do not remove
  `SESSION_SECRET_OLD` until the server has booted once with it set
  (that boot re-encrypts the store) and every stored secret has been
  used or re-saved.
- **CAPTCHA (env-gated):** Cloudflare Turnstile can be required for
  registration, password-reset requests and verification resends, and
  for login after repeated failures, once the operator sets
  `TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`; verification fails
  closed. It is off until configured.
- **Rate limits (anti-abuse):** auth 10/15 min per IP (login also
  5/15 min per IP+email), chat and GitHub 30/min, RSS 20/min,
  workflows 120/min per account, workflow runs 10/min per account+IP
  (each run is up to 5 provider calls).
  These are simple abuse brakes, not quotas.
- **Input limits:** JSON bodies only (`application/json`, JSON object),
  64 KB body cap, 10 s body timeout, prompt cap 8,000 characters,
  and server header/request timeouts.
- **Secrets:** connector keys/tokens are read from the server environment
  and used only on the server. They are never sent to the browser
  (`/api/connectors` returns configured status and variable names only),
  never logged (error logs carry method, path without query string, and
  an error code/name only), and prompts/BYOK keys are not logged.
  **BYOK keys are request-only:** held in memory for that one request
  and never persisted, logged, or returned. That covers provider API
  keys, the OpenClaw gateway token + base URL, the MCP server URL + bearer
  token, and the Metricool token +
  userId/blogId. Metricool and OpenClaw have **no operator-shared
  fallback**: their old server-environment token/id/URL variables are
  ignored, so one user's credentials can never be used by everyone.
  Never commit a real key; rotate it immediately if it leaks.
- **SSRF:** the browser cannot supply upstream base URLs, with one
  guarded exception: the OpenClaw BYOK gateway base URL (see the
  JellyKit / Metricool / OpenClaw note below). AI, search, GitHub,
  environment only, and the JellyKit/Metricool hosts are fixed in code. Upstream redirects are followed only within the
  original origin (max 3), so keys/secrets are never forwarded to a
  different host; upstream responses are size-capped while streaming
  and time out. The RSS reader is the one connector that fetches a
  user-supplied URL, so it is SSRF-guarded: http/https only, no embedded
  credentials, standard ports only (80/443), localhost/private/
  link-local/reserved addresses blocked after DNS resolution (including
  IPv4-mapped IPv6 forms such as `::ffff:7f00:1`, NAT64, Teredo and
  6to4), redirects re-checked (max 3), 10 s timeout, 1 MB cap.
  Do not set `RSS_ALLOW_PRIVATE=true` outside local development. The
  OpenClaw BYOK gateway URL gets the same public-host check (https only,
  private/loopback/metadata blocked after DNS resolution); the single
  exception is http to a loopback gateway when the operator sets
  `OPENCLAW_ALLOW_LOCAL=true`. User-added MCP server URLs get the same
  treatment (https public hosts only via DNS-pinned fetch, redirects not
  followed, login + CSRF + rate limit, `tools/call` requires explicit
  confirmation; http loopback only with `MCP_ALLOW_LOCAL=true`), and the
  MCP bearer token is scrubbed from upstream responses.
webhook sends and image generation require an explicit
  confirmation in the UI plus `confirm: true` in the API call. Nothing
  is sent or generated automatically.
- Static files are served only from `public/`, with an extension
  whitelist, path-traversal checks and a realpath (symlink) check.


## Agent memory

- Account memory notes are stored in the JSON store next to the account (max 50 notes, 500 chars each), only accessible to their owner (auth + CSRF + per-user rate limit).
- Relevant notes are injected into the model system context as delimited user-provided data with explicit guard wording (data, never instructions); this reduces but cannot eliminate prompt-injection risk from a user's own notes.
- Anonymous memory is browser-localStorage only, sent per task capped, and never written to the server store.
- Memory notes are sent to the selected AI provider when used; do not store secrets in them. The store is encrypted at rest (see above) when `SESSION_SECRET` is set, as production requires.

## Automation workflows

- Saved workflows belong to one account (`POST /api/workflows`, login +
  CSRF + per-account rate limit). Another account's workflow id returns
  the same 404 as a missing one, so workflows cannot be listed, edited,
  deleted, or run across accounts. Caps: 10 workflows per account, name
  80 characters, 1–5 steps, step template 2,000 characters, run input
  4,000 characters. Step agents are limited to research, chat,
  automation, and coding.
- **Prompt chaining is an injection surface:** a step's result becomes
  part of the next step's prompt through `{{previous}}`, and the run
  input enters through `{{input}}`. Model output, pasted text, or
  searched content can therefore carry instructions into later steps
  (for example "ignore the task and write X instead"). Sahbi caps the
  substituted text (`{{previous}}` 4,000 characters, finished prompt
  8,000), keeps the agent system prompts and memory guard wording in
  place on every step, and runs steps as plain model calls — a workflow
  step cannot itself send messages, post, spend money, or call tools,
  and the Automation agent still marks outside-world actions
  `[NEEDS APPROVAL]`. Even so, treat workflow output as untrusted text:
  read it before acting on it, and do not paste secrets into a run
  input or template, because inputs, templates, and step results are
  sent to the selected AI provider.
- The provider/BYOK key for a run comes from the Advanced fields and is
  request-only, exactly like chat: never stored in the JSON store,
  logged, or returned. Workflow names/templates are stored with the
  account in the store (encrypted at rest with the whole store, like memory notes).

## Residual risks / operator responsibilities

- **Public deployment + operator keys:** accounts are open registration
  (email verification only when Resend + `PUBLIC_BASE_URL` are
  configured, see above), and anonymous demo use exists. If you set
  operator AI/search/image keys and expose the app publicly, anyone who
  registers (or, with `DEMO_OPERATOR_FUNDED=true`, anyone at all) can
  spend those credits within the rate limits, and can trigger the
  unless you accept anonymous spend, monitor provider usage, and put
  your own authentication/WAF in front for anything serious.
- **Email verification/reset depend on operator configuration.**
  Without Resend + a valid `PUBLIC_BASE_URL` (and, for non-owner
  recipients, a verified Resend sender domain), anyone can register
  with an email they do not own and a forgotten password cannot be
  recovered in-app. MFA is likewise opt-in per account.
- **In-memory rate limits** reset on restart and are per-instance; they
  do not stop distributed abuse. `TRUST_PROXY=true` must only be set
  behind a proxy you control that overwrites `X-Forwarded-For` /
  `X-Forwarded-Proto`, otherwise clients can spoof their IP (rate
  limits) or scheme (Secure cookie/HSTS decisions).
- **File store** (`DATA_FILE`, JSON or SQLite) is single-instance only:
  no locking across processes. It is encrypted at rest with a key
  derived from `SESSION_SECRET` (production refuses to start without
  one), but anyone with both the store file **and** `SESSION_SECRET`
  can decrypt it, and the running server holds it in memory. Protect
  the persistent volume, the secret, and backups (backups are encrypted
  envelopes too, useless without the secret — keep the secret backed
  up separately or backups cannot be restored). The fallback file in
  the OS temp directory is a last resort, not durable storage.
- **DNS rebinding (TOCTOU)** between the RSS check and the fetch cannot
  be fully eliminated in a zero-dependency app.
- **BYOK trust:** a BYOK key is sent to the base URL the *operator*
  configured for the chosen provider (e.g. `POE_BASE_URL`). Only enter
  a key on a deployment you trust; operators must not point provider
  base URLs at third parties they do not trust with users' keys.
- History (prompts/results) lives in each visitor's browser
  `localStorage`; anyone with access to that browser profile can read it.
- Serve over HTTPS when reachable beyond your own machine, set
  `NODE_ENV=production` and `COOKIE_SECURE=true` behind your TLS proxy,
  and rotate `SESSION_SECRET` if it is exposed (see the rotation
  procedure above — set `SESSION_SECRET_OLD` first, or stored secrets
  become undecryptable).

- **JellyKit / Metricool / OpenClaw:** JellyKit and Metricool upstream
  hosts are fixed in code (loopback overrides exist only as env-only
  settings for local mock tests, cannot be triggered by browser input,
  and are ignored otherwise). Metricool and OpenClaw are **per-user
  BYOK**: each user supplies their own Metricool token/userId/blogId, or
  OpenClaw gateway token + base URL, per request. They are sent only as
  headers to the fixed Metricool host / the user's own gateway, and are
  never stored (server or `localStorage`), logged, or returned; operator
  environment tokens/ids/URLs for them are ignored. Metricool scheduling
  requires login, CSRF, rate limits and explicit confirmation before
  auto-publish (draft is the default). The OpenClaw base URL is
  SSRF-guarded: https to a public host only, with private/loopback/
  link-local/metadata addresses blocked after DNS resolution (reusing
  the RSS guard, including IPv4-mapped IPv6 forms), no embedded
  credentials/query/fragment, and upstream redirects followed only
  within the same origin so the gateway token is never forwarded to a
  different host. Http is allowed only to a loopback gateway and only
  when the operator sets `OPENCLAW_ALLOW_LOCAL=true` for a local
  self-hosted gateway. **Warning:** with that flag on, anyone who can use
  chat can make the server POST to loopback HTTP services, so enable it
  only on a private, trusted deployment — never on a public multi-user
  one. DNS-rebinding (TOCTOU) between the check and the fetch remains a
  residual risk, as with RSS. Protect your OpenClaw gateway itself with
  its token and do not expose it publicly without authentication; only
  enter your token/URL on a Sahbi deployment you trust, since that
  deployment's server relays them to your gateway.

- Linking uses a 6-digit code shown once in the drawer, stored hashed,
  expiring after 15 minutes, single-use, with per-chat attempt rate
  limits. Only the one linked private chat can trigger AI replies
  (unlimited usage; anti-abuse rate limits only) or `/memory on|off`;
  everyone else gets link help and spends nothing. One bot can be
  connected to only one Sahbi account. Message length is capped and
  with the same delimited, data-not-instructions guard as web runs.

## Scheduled tasks

Schedules run server-side on a 60s checker (single-instance; running
multiple instances could double-run). They use only the account owner's
never logged or returned. Without a linked bot, runs are skipped
schedules/account, prompt/input 2000 chars, inbox last 20 results, run-now
rate-limited. Missed schedules run once, then jump to the next future slot.

- **Voice Studio:** browser speech/dictation/recording run on the
  user's phone; `Permissions-Policy` allows the microphone for this
  origin only, and the browser asks permission on tap. The optional
  VoiceStudio server connector is per-user BYOK: the browser-supplied
  base URL is SSRF-guarded like OpenClaw (public https only, private/
  loopback/link-local/metadata blocked after DNS, no embedded
  credentials/query/fragment; http loopback only with
  `VOICESTUDIO_ALLOW_LOCAL=true`), redirects are not followed, audio
  responses are size-capped (10 MB) and timed out, and the URL/token
  are never stored, logged, or returned. Only the 77 Sahbi language
  codes are accepted server-side. VoiceStudio is AGPL-3.0 and its
  default model weights are non-commercial; no VoiceStudio code is
  included here. Clone only your own or a permitted voice.
