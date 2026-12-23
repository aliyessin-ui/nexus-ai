# Security Policy

## Reporting a vulnerability

If you find a security issue in Nexus AI, please report it privately instead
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
  workflows, Telegram, webhook, RSS, image, and the GitHub tool) requires a
  double-submit `X-CSRF-Token` header matching the CSRF cookie
  (timing-safe compare), plus Origin / Sec-Fetch-Site checks when the
  browser sends them. The CSRF token is rotated on register/login/logout.
  Cookies are `SameSite=Strict`; the session cookie is also `HttpOnly`
  and `Secure` in production / behind HTTPS / with `COOKIE_SECURE=true`.
- **Accounts:** passwords are hashed with scrypt; session tokens are
  random, hashed at rest, and revoked on logout (a prior session is
  revoked on login/register). Login errors are generic and unknown
  emails run the same scrypt check against a dummy hash, and duplicate
  registration returns a generic error, so responses do not reveal
  whether an email is registered. Passwords must be 10–200 characters
  and not a common password or the email address itself.
- **Rate limits (anti-abuse):** auth 10/15 min per IP (login also
  5/15 min per IP+email), chat and GitHub 30/min, RSS 20/min,
  Telegram/webhook 10/min, image 5/min, all per IP, with `Retry-After`;
  workflows 120/min per account, workflow runs 10/min per account+IP
  (each run is up to 5 provider calls).
  These are simple abuse brakes, not quotas.
- **Input limits:** JSON bodies only (`application/json`, JSON object),
  64 KB body cap, 10 s body timeout, prompt cap 8,000 characters,
  Telegram/webhook/image text caps, model/provider/GitHub name patterns,
  and server header/request timeouts.
- **Secrets:** connector keys/tokens are read from the server environment
  and used only on the server. They are never sent to the browser
  (`/api/connectors` returns configured status and variable names only),
  never logged (error logs carry method, path without query string, and
  an error code/name only), and prompts/BYOK keys are not logged.
  **BYOK keys are request-only:** held in memory for that one request
  and never persisted, logged, or returned. That covers provider API
  keys, the OpenClaw gateway token + base URL, and the Metricool token +
  userId/blogId. Metricool and OpenClaw have **no operator-shared
  fallback**: their old server-environment token/id/URL variables are
  ignored, so one user's credentials can never be used by everyone.
  Never commit a real key; rotate it immediately if it leaks.
- **SSRF:** the browser cannot supply upstream base URLs, with one
  guarded exception: the OpenClaw BYOK gateway base URL (see the
  JellyKit / Metricool / OpenClaw note below). AI, search, GitHub,
  Telegram, webhook and image endpoints come from the server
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
  `OPENCLAW_ALLOW_LOCAL=true`.
- Telegram sends, webhook sends and image generation require an explicit
  confirmation in the UI plus `confirm: true` in the API call. Nothing
  is sent or generated automatically.
- Static files are served only from `public/`, with an extension
  whitelist, path-traversal checks and a realpath (symlink) check.


## Agent memory

- Account memory notes are stored in the JSON store next to the account (max 50 notes, 500 chars each), only accessible to their owner (auth + CSRF + per-user rate limit).
- Relevant notes are injected into the model system context as delimited user-provided data with explicit guard wording (data, never instructions); this reduces but cannot eliminate prompt-injection risk from a user's own notes.
- Anonymous memory is browser-localStorage only, sent per task capped, and never written to the server store.
- Memory notes are sent to the selected AI provider when used; do not store secrets in them. The JSON store is not encrypted at rest.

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
  (for example "ignore the task and write X instead"). Nexus caps the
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
  account in the JSON store (not encrypted at rest, like memory notes).

## Residual risks / operator responsibilities

- **Public deployment + operator keys:** accounts are open registration
  with no email verification, and anonymous demo use exists. If you set
  operator AI/search/image keys and expose the app publicly, anyone who
  registers (or, with `DEMO_OPERATOR_FUNDED=true`, anyone at all) can
  spend those credits within the rate limits, and can trigger the
  configured Telegram/webhook sends. Keep `DEMO_OPERATOR_FUNDED=false`
  unless you accept anonymous spend, monitor provider usage, and put
  your own authentication/WAF in front for anything serious.
- **No email verification or password reset.** Anyone can register with
  an email they do not own, and a forgotten password cannot be
  recovered in-app (the operator would have to edit the store).
- **In-memory rate limits** reset on restart and are per-instance; they
  do not stop distributed abuse. `TRUST_PROXY=true` must only be set
  behind a proxy you control that overwrites `X-Forwarded-For` /
  `X-Forwarded-Proto`, otherwise clients can spoof their IP (rate
  limits) or scheme (Secure cookie/HSTS decisions).
- **JSON file store** (`DATA_FILE`) is single-instance only: no locking
  across processes, no encryption at rest. Protect it with a persistent
  volume, restrictive permissions and backups; it contains emails,
  scrypt password hashes and hashed session tokens. The fallback file
  in the OS temp directory is a last resort, not durable storage.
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
  and rotate `SESSION_SECRET` if it is exposed.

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
  enter your token/URL on a Nexus deployment you trust, since that
  deployment's server relays them to your gateway.

## Per-user Telegram bot

- Logged-in only (`POST /api/telegram-bot`, CSRF + per-user rate limit).
  Each user connects their **own** BotFather bot token and **own**
  provider API key (Poe/OpenAI/OpenRouter/Groq/DeepSeek, optional model).
  The token is verified with `getMe` against the fixed
  `https://api.telegram.org` host (an env-only http loopback override
  exists for local mock tests and is ignored otherwise; browser input can
  never set the host, and redirects are never followed so the token in
  the URL cannot be forwarded).
- Bot token and provider key are stored **AES-256-GCM-encrypted** (random
  IV, AAD bound to the account + purpose) with a key derived via HKDF
  from `SESSION_SECRET`, which must be at least 32 characters in
  production or Connect is refused with a clear error. Secrets are
  decrypted in memory only per webhook/disconnect, and are never
  returned to the browser (status is metadata only), logged, or sent to
  the Telegram chat. Rotating `SESSION_SECRET` makes stored secrets
  undecryptable: disconnect (which still wipes locally) and reconnect.
- Webhooks go to `PUBLIC_BASE_URL/api/telegram/webhook/<random-bot-id>`
  (operator must set `PUBLIC_BASE_URL` to the public https URL; Connect
  is refused with a hint otherwise) with a random per-bot
  `secret_token`; only its SHA-256 hash is stored and the
  `X-Telegram-Bot-Api-Secret-Token` header is compared timing-safe
  before the body is processed. Unknown bot and wrong secret get the
  same generic 403. Bodies are capped at 64 KB, non-message/non-text/
  non-private updates are ignored, duplicate `update_id`s are dropped,
  and the webhook always answers 200 after handling so Telegram does not
  retry and re-spend the user's key.
- Linking uses a 6-digit code shown once in the drawer, stored hashed,
  expiring after 15 minutes, single-use, with per-chat attempt rate
  limits. Only the one linked private chat can trigger AI replies
  (unlimited usage; anti-abuse rate limits only) or `/memory on|off`;
  everyone else gets link help and spends nothing. One bot can be
  connected to only one Nexus account. Message length is capped and
  replies are chunked to Telegram's limits; memory notes are injected
  with the same delimited, data-not-instructions guard as web runs.
- Disconnect calls `deleteWebhook` and wipes the whole stored config
  even if Telegram is unreachable (with a warning to revoke the token in
  @BotFather). Anyone who obtains a user's bot token controls that bot:
  treat it like a password, and only connect it on a Nexus deployment
  you trust, since that deployment's server holds it (encrypted) and
  relays your provider key to the provider base URL the operator
  configured, exactly like BYOK chat.

## Scheduled tasks

Schedules run server-side on a 60s checker (single-instance; running
multiple instances could double-run). They use only the account owner's
connected Telegram bot encrypted provider key — decrypted in memory per run,
never logged or returned. Without a linked bot, runs are skipped
(`needs-telegram`) with no provider call and no quota charge. Caps: 10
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
  are never stored, logged, or returned. Only the 77 Nexus language
  codes are accepted server-side. VoiceStudio is AGPL-3.0 and its
  default model weights are non-commercial; no VoiceStudio code is
  included here. Clone only your own or a permitted voice.
