# Changelog

## Unreleased

- Legal gaps (easy set): `OPERATOR_NAME`/`SUPPORT_CONTACT` env values
  are substituted (HTML-escaped, safe defaults, `SUPPORT_EMAIL`
  fallback) into the legal pages at serve time instead of showing raw
  `{{...}}` placeholders; Terms/Privacy/Support drafts expanded
  (minimum age, AI-output ownership, content licence, indemnity,
  copyright/repeat-infringer, changes notice, termination/export;
  retention matching actual counters/sessions/logs, sub-processors,
  international transfers, breach notification, private-channel
  privacy requests) with HTML and `legal/*-DRAFT.md` in sync and an
  effective date; `NOTICE.md` added (MIT covers code, not the Sahbi AI
  name/fennec logo/branding). New `tests/legal.test.js`.

## 0.5.0 - 2026-12-26

- Audit fixes (#49-#58): `npm run check` now syntax-checks every JS
  file (was a hand list missing `public/theme-init.js`); `.codegraph/`
  gitignored; deterministic WebAuthn/CBOR fuzz tests (39 assertions)
  plus fixes for null-input TypeErrors and even/leading-zero RSA
  parameters; `server.js` split into deep `lib/` modules
  (4,536 -> ~3,600 lines, no behavior change, no circular imports);
  rate-limit buckets shared across instances when the SQLite adapter
  is active (`rate_limits` table, in-memory fallback unchanged).


- Passkeys / WebAuthn (#46): optional passwordless sign-in
  alongside password + TOTP, zero dependencies (`lib/webauthn.js`:
  hand-rolled bounds-checked CBOR/COSE, ES256 + RS256 via
  `node:crypto`; attestation `none` + `packed`, others rejected).
  Usernameless/discoverable login with user verification required
  (satisfies MFA), single-use session/IP-bound challenges, RP
  ID/origin only from `PUBLIC_BASE_URL` (localhost dev exception),
  sign-count clone detection, add/remove gated by password (+ MFA
  when enabled) with session rotation. UI: "Sign in with a passkey",
  "Add a passkey", list/remove in account controls. New
  `public/passkeys.js` + `tests/passkeys.test.js` (55 assertions,
  synthetic ES256/RS256 authenticator) wired into `npm run check` /
  `npm test`; service-worker shell bumped.

- Session hardening (#44): 7-day idle timeout (`lastSeenAt`,
  persisted at most hourly; legacy sessions grandfathered once) on top
  of the 30-day absolute cap, which activity/rotation never extends.
  Session id rotates — old id invalid, other sessions revoked — on MFA
  enable/disable/recovery-code regeneration and password change.
  Google OAuth state cookie remains the targeted `SameSite=Lax` exception; email verify/reset returns verified under Strict. New `tests/session-hardening.test.js` (29 assertions) wired
  into `npm test`.

- No fallback demo secret (#42): removed the hard-coded public
  string that demo identity/quota-cookie HMAC fell back to when
  `SESSION_SECRET` was unset. Production now means
  `NODE_ENV=production` **or** an https `PUBLIC_BASE_URL` for secret
  policy — missing/short `SESSION_SECRET` refuses to start under either
  signal (store encryption, per-secret encryption, demo signing).
  Development without a secret uses an ephemeral per-process random
  demo secret with a loud warning (never a known string, never used
  for store/per-secret encryption). Demo cookies are HMAC-signed in
  both editions; cookies forged with the old public string are
  rejected. New `lib/session-secret.js` + `tests/demo-secret.test.js`
  (19 assertions) wired into `npm run check` / `npm test`.

- MFA recovery codes hardened (#40): new codes carry 80 bits of
  entropy (10 random bytes, grouped base32 `XXXX-XXXX-XXXX-XXXX`)
  instead of 48 bits, and are stored as HMAC-SHA256 under a pepper
  HKDF-derived from `SESSION_SECRET` (dedicated info string,
  `hmac1:<kid>:<hex>`) instead of unsalted SHA-256, so a leaked store
  cannot be brute-forced offline. `SESSION_SECRET_OLD` verifies codes
  during rotation. Legacy codes still work once until regenerated;
  account status flags outdated codes (`mfaRecoveryCodesOutdated`),
  the UI prompts regeneration, and the new
  `mfa-regenerate-recovery-codes` account action (password + current
  MFA/recovery code) replaces all codes. Recovery attempts stay
  rate-limited (login/account limits; MCP prepare-call gained a
  dedicated limit). `tests/mfa.test.js` extended (64 assertions).

- Store encryption at rest: the whole account store (JSON file and
  SQLite whole-state row, including `.bak`/fallback copies) is now an
  AES-256-GCM envelope (`sahbi-store:v1:<kid>:iv:tag:ct`, random IV per
  save) keyed by HKDF-SHA256 from `SESSION_SECRET` with the dedicated
  info string `sahbi-store-v1`. Legacy plaintext stores migrate on
  first load; `SESSION_SECRET_OLD` decrypts only so rotation
  re-encrypts the store on first boot. Tampering or a wrong/missing
  secret fails closed (startup aborts, store untouched — never
  quarantine-and-start-empty). Production without a >=32-character
  `SESSION_SECRET` refuses to start; development without a secret runs
  in plaintext with a loud warning. Account export stays readable
  JSON. New `tests/store-encryption.test.js` (45 assertions) wired
  into `npm test`; existing store-reading tests now decrypt the
  envelope and assert the raw file is not readable.

- Key rotation for encrypted secrets: stored per-user secrets (MFA
  TOTP, automation provider key, Google refresh token and PKCE verifier) now use `v2:<key-id>:iv:tag:ct`
  AES-256-GCM ciphertexts (key id = short fingerprint of the
  HKDF-derived key, bound into the AAD). `SESSION_SECRET` encrypts;
  optional `SESSION_SECRET_OLD` decrypts only, and values encrypted
  under the old key — or in the legacy `v1` format, which still
  decrypts with either secret — are re-encrypted under the current key
  on use and persisted. Rotation procedure documented in SECURITY.md
  and `.env.example`. Tampering, wrong keys and unknown key ids fail
  closed. New `tests/secret-rotation.test.js` (28 assertions) wired
  into `npm test`.

- Password hashing hardening (#34): scrypt raised to OWASP parameters
  (N=131072, r=8, p=1, 64-byte key; was N=16384) with `maxmem` sized for the
  ~128 MiB working set, and all hashing/verification is now async
  `crypto.scrypt` (register, login incl. dummy-hash timing, reset,
  change-password/account controls) so it never blocks the event loop.
  Stored parameters are bounds-checked before verifying (N/r/p/key/salt and
  total-memory caps), old hashes remain verifiable and are transparently
  rehashed to current parameters on successful login. New
  `tests/password-scrypt.test.js` (16 assertions) wired into `npm test`.

- Rebrand to **Sahbi AI** — "Your smart sahbi, right in your phone" /
  "صاحبك الذكي يساعدك، في تلفونك". Every name, storage key, cookie and
  identifier renamed, with one-time migration so existing accounts,
  schedules and browser data survive.

- UI languages (#30): full interface in English, Arabic and Algerian
  Darija with a persisted switcher and RTL layout (dictionary in
  `public/i18n.js`, 778 strings; agent replies unchanged).

- Docs (#28): ROADMAP refreshed — Done now runs through 0.4.0 plus the
  Unreleased fixes (it previously stopped at v0.2.0 and listed shipped
  auth/OAuth work as ideas); next candidates stated honestly (embeddings,
  Web Push, e2e tests, store scaling deferred) with feedback links to
  issues #1-#3.

- Dead code cleanup (#26): removed unused `findProvider` from `server.js`
  (zero callers; audit of server/lib/public found no other unused
  top-level functions/constants or unreachable branches). Regression
  assertion in `tests/architecture-fixes.test.js`.

- RAG fix (#23): Arabic normalization in BM25 tokenization (diacritics and
  tatweel stripped, alef/ya/ta-marbuta variants folded, so المدرسة matches
  المدرسه and إسلام matches اسلام; stored text untouched); storage budget
  is now an estimated ~4 MB serialized size aligned to the ~4-5 MB
  localStorage quota, checked before saving with a clear error instead of
  the old 3,000,000-character cap that could fail at the browser quota;
  multi-tab safety — saves re-read and merge by document id (explicit
  deletions honoured) and a `storage` event refreshes other tabs, so
  last-tab-wins document loss is reduced. Service-worker shell bumped to
  `v9`. `tests/rag.test.js` now 76 assertions incl. Arabic variant
  matching, byte budget and merge.

- Service-worker fix (#21): navigation caching only caches the shell (`/`, `/index.html`, successful responses) as the shell — legal/404 pages can no longer overwrite the offline home page, and subresource caching is limited to shell assets; updates no longer reload while the user is typing (new worker waits, "Update ready" banner, reload only after confirmation, no reload on first install); single version source `SHELL_VERSION` in `sw.js` with the cache name derived from it, bumped to `v8`. Smoke assertions in `tests/pwa.test.js` (20 assertions).

- Email silent-failure fix (#19): Resend send failures are now logged (kind + reason, never recipient/token) and surfaced as `email.lastFailure` in `/api/health` (generic API responses unchanged, no enumeration); partial config (only one of `RESEND_API_KEY`/`EMAIL_FROM`) is reported as `email.misconfigured` with the missing variable named, in health and the boot log; registration no longer locks a user out when verification mail cannot be sent (marked verified, signed in, `emailVerification: "unavailable"` in the response). New `tests/email-failures.test.js` (20 assertions) wired into `npm test`.

- Scheduler hardening (#17): per-schedule run lock (concurrent run-now/checker overlap cannot double-spend; second run-now gets 409 `schedule_busy`), due runs run in parallel with a cap of 3, invalid `nextRun` disables the schedule visibly (`lastStatus`/`lastError`, inbox entry, log; resume/edit recomputes and clears), and runs missed during downtime (>5 min late) are recorded in the inbox with a missed count + `lastMissedAt` before one catch-up run; the checker also runs once at boot. `normalizeSchedules` now preserves object identity so parallel updates cannot be lost and double-run. Mock-provider tests in `tests/schedules.test.js` (52 assertions).

- Security fix (#15): MFA hardening — changing MFA (setup while enabled) now requires the current TOTP or a recovery code in addition to the password (previously password alone silently replaced an enabled MFA), and TOTP replay is prevented by remembering the last used step per user and rejecting reuse inside the validity window (the enabling code cannot be replayed at login). `tests/mfa.test.js` extended (25 assertions).

- Docs (#13): SECURITY.md now describes the email verification, password reset, and opt-in TOTP MFA that actually exist (env-gated, `PUBLIC_BASE_URL`-only links), instead of claiming none exist.

- Security fix (#11): account-email verification/reset links no longer fall back to the request `Host` header (reset-link poisoning). Links use only a validated `PUBLIC_BASE_URL` https origin (http allowed for loopback only; no credentials/path/query/fragment); if email is configured but `PUBLIC_BASE_URL` is unset/invalid, no token is minted and no mail is sent, a clear config error is logged, API responses stay generic, and registration/login do not lock users out. New `tests/email-links.test.js` wired into `npm test`.

- Bug fix (#8): OCR now spends the user's BYOK key, not the operator's — the client sends `byok: { apiKey }` (plus OpenClaw `baseUrl`) like chat instead of a flat `apiKey` the server ignored, and `handleOcr` calls `resolveRunProvider(body, actor)` in the defined order with chat-style error mapping, so anonymous demo OCR without BYOK hits the demo gate. New `tests/ocr.test.js` wired into `npm test`.

- RAG — chat with your documents: Tools drawer "My documents" panel adds
  TXT/MD/CSV/JSON/DOCX/XLSX/PDF files (existing on-device `files.js`
  extraction, 10 MB / 200k-char caps) or pasted text, chunks them
  (~800 chars, ~120 overlap) and stores chunks + metadata only in
  localStorage (max 50 documents / 3,000,000 stored chars, clear error
  when full or when the browser quota rejects the write; list/delete with
  chunk counts). Retrieval is client-side BM25 keyword ranking — free,
  offline, no key; embeddings are documented as future work, not shipped.
  "Use my documents" toggle makes Chat/Research send the top 6 excerpts
  (6,000-char cap, re-validated server-side via the shared
  `public/rag.js` core) delimited as untrusted data with `[doc name]`
  citation and say-when-not-in-docs instructions; excerpts are never
  persisted server-side. Service-worker shell bumped to
  `sahbi-shell-v5` including `/rag.js`. New `tests/rag.test.js`
  (63 assertions: chunking/overlap, storage caps, BM25 order incl.
  Arabic, injection format/caps, server injection via mock provider).

- README screenshots: four real phone-width (390×844, Dark emerald) captures
  of this edition running locally — home/agents, AI Chat result (Arabic demo
  content), Tools drawer, Coding project — added near the top of the README
  with captions. Binary PNGs cannot be published through the UTF-8-only
  tooling used here (verified: MCP `create_or_update_file` UTF-8-encodes its
  string content), so captures are stored in `docs/screenshots/` as
  `.png.b64` base64 text plus `.svg` wrappers embedding the same PNG, which
  is what the README displays. No hosted demo link added.

- Feedback-ready repo: README "Feedback wanted" section with specific questions (install friction, most useful agent, missing feature, phone UX), Docker quick start, Node 22+ correction, hosted demo link removed from README.

- Short README BYOK note (providers incl. Poe, request-only keys); the full beginner in-app guide lives in the hosted edition only.

- CAPTCHA (Cloudflare Turnstile, env-gated): human check required for registration, password-reset requests and verification resends, and for login after 3 failed attempts, once the operator sets `TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` (free widget, hostname = site hostname; see README). Disabled and invisible until then (`captchaConfigured: false` in `/api/health`); secret key never leaves the server, tokens verified server-side via DNS-pinned fetch and fail closed. README/RAILWAY-SETUP also document the Resend custom-domain steps (DKIM/SPF verification + `EMAIL_FROM` on your own domain) needed before verification/reset mail reaches anyone but the Resend account owner — requires owning a domain, not yet done.

- Engineering Skills: 27 promoted
  mattpocock/skills workflows (20 engineering + 7 productivity, MIT with
  licence/credit) added as slash commands and a Tools picker. Only the
  selected skill and its delegated skills are injected per request; Sahbi
  limits override local-repo/shell/tracker steps, returning copy-ready
  artifacts instead of claiming execution. New
  tests/engineering-skills.test.js (19 assertions).

- Homepage defects fix (fennec2, local only, not pushed): fennec replaced
  with a clean sitting cutout (edge flood-fill background removal, interior
  holes filled, alpha=255 inside silhouette, verified on dark green with no
  black patches); Arabic tagline fixed RTL as two lines
  "ذكاؤك الاصطناعي... / قوة عملك."; bottom nav now opaque solid with extra
  page bottom padding so content is not hidden behind it; hero line-height
  raised to 1.12.
- Fennec fix + full-page zellige (fennec1, local only, not pushed): fennec
  replaced with a transparent-background cutout from the preview light side
  (random-walker segmentation, feathered edges) so fur is natural tan/cream
  in both Dark and Light — no blend/invert/hue filters. Zellige pattern now
  a fixed full-page layer behind everything in both themes, cards/drawer
  slightly translucent so it shows through subtly.

- Homepage exactly like preview (local only, exact1): flat emerald
  Dark `#0A2A1F` / Light `#EAF7EF`; geometric logo + Sahbi AI (AI
  green), bell, circular zellige avatar (`drawer-toggle`, signed-in
  initial) opening the drawer; full-width Dark/Light/System pill
  (icons, selected filled); "✦ MADE FOR ALGERIA" badge, "Your AI. /
  Your workforce." (green), Arabic "ذكاؤك الاصطناعي... قوة عملك." +
  "Tasks, docs & ideas — done with you, in Arabic and English.";
  sitting fennec (new embedded crop) right with zellige arch/
  sparkles/pattern; "Try the demo" pill + play circle scroll to the
  composer; New task card (⌘K, "Ask Sahbi anything...", wired
  +/attach/image/mic, green send circle = Run agent) with
  Advanced/BYOK and result below; Summarize/Write/Code/Translate
  chips; fixed bottom nav Home (active)/Tasks/Library/Settings
  opening drawer targets. All existing IDs/functionality kept; no
  subscriptions/Polar/plans and no Instagram agent in this copy.
  Cache-bust `?v=exact1`.

- Voice Studio tool (local only): drawer "Voice Studio · الصوت" with
  languages filtered to the 77 Sahbi languages only (default Darija) —
  browser text-to-speech (rate/pitch, voice matched to the selected
  language), dictation where the browser supports it, and microphone
  recording with play/download, all on the phone. Optional per-user
  VoiceStudio server connector (BYOK URL + token, request-only, never
  stored) proxying its OpenAI-compatible `/v1/models` and
  `/v1/audio/speech` with SSRF guard (public https; http loopback only
  with `VOICESTUDIO_ALLOW_LOCAL=true`), 10 MB audio cap, and the same
  77-language filter enforced server-side. Microphone permission is
  allowed for this origin only and asked only on tap. Cache-bust
  `?v=voice1`.

- Emerald night retheme (local only): Sahbi UI moved to the exact
  Emerald night palette (base `#4da277`; 100 `#eaf4ef`, 200 `#cde5d9`,
  300 `#aad2be`, 400 `#82bea0`, 500 `#4da277`, 600 `#3f8562`,
  700 `#31684c`, 800 `#234b37`, 900 `#173124`), bg `#0d1f16`,
  text `#eaf4ef`, muted `#aad2be`, dark on-primary text for AA
  contrast; Design System tool defaults to Emerald night with the
  exact generated palette. Cache-bust `?v=emerald1`.

- Algerian green retheme (local only): Sahbi UI tokens/gradients/
  zellige moved from purple/cyan/fuchsia on navy to the Algerian
  green palette (primary `#007a3d`, bg `#04150c`, surface `#072416`,
  text `#e0efe8`, muted/accent `#85bfa2`, palette 100-900 tokens);
  flat, AA contrast; Design System tool defaults to Algerian green.
  Cache-bust `?v=green1` hosted / `?v=oss12` sync.

- Automation workflows (Phase 6, local only): per-account saved agent chains (max 10 workflows, name 80 chars, 1–5 steps, agents research/chat/automation/coding, step template 2000 chars with `{{input}}` / `{{previous}}` placeholders) in the JSON store; `POST /api/workflows` list/create/update/delete/run (login + CSRF + rate limits, ownership isolation with 404 across accounts); drawer "Workflows · الأتمتة" with list, step editor, one-tap templates (Content post research→chat→automation, Business idea, Study summary), run input, and per-step results; steps execute sequentially server-side reusing the chat agent prompts, same-language rule, Research search, and memory injection, stopping on the first error with earlier results kept; provider/BYOK key from the Advanced fields per run only, never stored; substitution caps (input/previous 4000 chars, finished prompt 8000). Unlimited use, anti-abuse rate limits only. Mock tests `tests/workflows.test.js`; cache-bust `?v=oss10`.

- Design System (Phase 5, local only): `--ds-*` design tokens in styles.css (color/spacing/radius/type, legacy vars aliased), buttons/inputs/cards/chips/drawer/plans refactored to tokens (flat, no shadow/blur/animation), DESIGN.md; drawer Tools "Design System · نظام التصميم" generator (5 presets, base color, palette shades, typography/spacing/radius tokens, live component preview, WCAG contrast, copy/download CSS+JSON, client-side only). Cache-bust `?v=oss9`.

- Code runner + live preview (Phase 4, local only): drawer "Code · الكود" runs JavaScript / previews HTML in a sandboxed iframe (`sandbox="allow-scripts"`, no allow-same-origin, `/sandbox.html` harness with network-blocking CSP, postMessage source validation, 3s timeout, output cap, examples, copy/download .js/.html); coding results can open in the code tool. No server code execution. Cache-bust `?v=oss8`.


- Agent memory (Phase 2, local only): per-account memory notes (max 50, title 80/text 500 chars) in the JSON store with CRUD + toggle (`POST /api/memory`, auth + CSRF + per-user rate limit, ownership isolation); drawer "Memory · الذاكرة" UI; relevant notes (keyword scoring, max 5) injected as delimited user-provided context with prompt-injection guard wording, visible prompt/history unchanged. Anonymous memory lives in localStorage only, sent per task capped and never stored server-side. Cache-bust `?v=oss6`.

- Phone tools (Phase 1, local only): client-side text/document (.txt/.md download, print/PDF, count, case, dedupe/sort lines), data (JSON/CSV/Base64/URL), image resize/compress, file info + SHA-256 in drawer Tools. Files never uploaded; zero dependencies; cache-bust `?v=oss5`.

- Added OpenClaw, Metricool and JellyKit connectors: JellyKit free MCP
  tool search (fixed host, no key), Metricool brands/scheduled
  posts/schedule (login + CSRF + rate limit, draft by default, confirm
  before auto-publish), and OpenClaw as an OpenAI-compatible AI provider.
  Connector chips added; cache-bust bumped.
- Metricool and OpenClaw are now **per-user BYOK** (everyone gets the
  features; tokens are each user's own, never operator-shared): users
  enter their own Metricool token/userId/blogId in the drawer tool, or
  their own OpenClaw gateway token + base URL in the provider fields,
  per request only — never stored, logged, or returned. The old
  operator environment variables (`METRICOOL_TOKEN`,
  `METRICOOL_USER_ID`, `METRICOOL_BLOG_ID`, `OPENCLAW_TOKEN`,
  `OPENCLAW_API_KEY`, `OPENCLAW_BASE_URL`) are ignored and should be
  removed. OpenClaw gateway URLs are SSRF-guarded (https public hosts
  only; http loopback only with `OPENCLAW_ALLOW_LOCAL=true` for a local
  self-hosted gateway). Chips show "BYOK" for both; cache-bust bumped.

## 0.4.0 - 2026-12-26

- MCP: paginated tool listing (up to 100 tools / 20 pages), and calls now
  require the account password plus enabled MFA/TOTP or a recovery code.
  Short-lived one-use approvals are bound to the user session and exact
  call parameters, rejecting altered or replayed requests.
- SSRF protection: honor DNS-pinned fetches at upstream call sites and
  consistently recognize the full IPv4 loopback range.
- CI now tests on Node.js 22, matching the documented runtime requirement.

## Shipped before 0.4.0 (previously listed as Unreleased)

- Gmail + Google Calendar OAuth connectors (per-user, env-gated): PKCE + state flow, refresh token AES-256-GCM encrypted per user and never returned/exported, Gmail list/search/read, send and Calendar event creation only after explicit UI confirmation, upcoming events, disconnect revokes at Google, optional read-only inclusion of recent email/events in agent runs. Honestly disabled (`configured: false`, connect returns 503) until the operator sets `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` from a Google OAuth app (see README setup, incl. test-users/verification warning for restricted Gmail scopes).


- Fuller Coding: multi-file project editor on the phone (localStorage, max 50 files), ZIP import/export, send project to the Coding agent, save agent code blocks labelled with a path (```js src/app.js) into the project, HTML preview with sibling CSS/JS inlined in the sandbox, and GitHub file writes + issue creation with the user's own token via `/api/github-write` (confirmation required, token request-only and never stored/logged, api.github.com via DNS-pinned fetch). No terminal, git clone, or server-side code execution beyond the existing browser sandbox.

- Stronger files: client-side TXT/MD/CSV/JSON/DOCX/XLSX/PDF text extraction (PDF limited, scanned PDFs need OCR), AI image transcription (OCR) via the user's vision model/key (`/api/ocr`), and result export as MD/TXT/DOCX/XLSX/PDF (PDF Latin-text best; DOCX for Arabic).

- PWA: installable manifest + maskable icons, service-worker app shell with offline fallback, install prompt (incl. iOS hint), share target into composer, opt-in local notifications for scheduled results. No Web Push server yet (needs VAPID + subscription storage).

- Removed the Telegram feature entirely (bot, connector, and schedule delivery); scheduled tasks now use a stored encrypted automation provider key and deliver to the in-app inbox.


- Legal identity/support contact via `OPERATOR_NAME`/`OPERATOR_COUNTRY`/`SUPPORT_EMAIL` env, templated into legal pages.

- SQLite store adapter (`STORE_ADAPTER=sqlite`, Node 22, WAL, JSON migration on first boot); JSON remains default.

- Email verification + password reset via Resend (`RESEND_API_KEY` + `EMAIL_FROM`); honestly disabled until configured, existing accounts unaffected.

- `DATABASE.md`: persistence adapter interface and SQLite/Postgres migration path; health reports the active store adapter.

- DNS-pinned fetch for user-supplied URLs (RSS, OpenClaw, VoiceStudio): connects only to validated public addresses, closing the DNS-rebinding gap; SSRF classification extracted to `lib/ssrf.js`.

- TOTP MFA for accounts: authenticator setup/enable/disable in Account controls, encrypted secret at rest, one-time recovery codes, MFA code required at login when enabled.

- Easy-task batch: frontend tools module split (`public/tools.js`), browser smoke test, and persistence extracted behind a store adapter (`lib/store.js`) ready for a future database backend.



- Security hardening: strict CSP and security headers on every response
  (HSTS over HTTPS/production), CSRF on register/login and the GitHub
  tool (it already covered chat/tools/logout) with Origin/Sec-Fetch-Site
  checks and token rotation, `SameSite=Strict` cookies, generic auth
  errors with dummy-hash timing equalisation (no email enumeration),
  common-password rejection, per-tool rate limits with `Retry-After`,
  JSON content-type/object enforcement, streaming upstream size caps,
  same-origin-only upstream redirects, an RSS SSRF fix for IPv4-mapped
  IPv6 (`::ffff:7f00:1`) and other embedding forms, static-file
  realpath/extension checks, client link/image scheme whitelists, and
  log redaction. Added `tests/security.test.js`; see `SECURITY.md` for
  residual risks.

## 0.3.0

- Synced the open-source edition with the hosted site interface: flat
  fennec/zellige design, Settings drawer, 77 languages (18 + "+59 more"),
  automatic same-language replies, header avatar, accounts with persistent
  storage and the Railway Volume permission fix.
- Everyone gets every feature: all agents, live search, GitHub, RSS,
  (simple anti-abuse rate limits remain).
- Removed the hosted edition's paid-tier code, pages, and setup docs.

## 0.2.0

- Multi-provider AI, Tavily/Brave web search with sources, GitHub read-only
  guard, and optional image generation.
- Connectors dashboard, history search/filter, Arabic subtitles and RTL.

## 0.1.0

- Initial open-source release: four agents, phone-first dashboard,
  OpenAI-compatible provider proxy, local history.

## Shipped before 0.4.0 — Phase 7: scheduled tasks
- Schedules · الجدولة drawer: daily/weekly prompt or workflow schedules with
  timezone, run-now, pause/resume, edit/delete, and an in-app results inbox.
- 60s server checker (single-instance, `SCHEDULE_CHECK_MS` override); runs
  count against plan quota in hosted editions. Cache-bust bumped.

- Green-only purge: all UI colors remapped to Algerian green palette; fennec hue-tinted green; design presets are green variations only.

- Dark/Light/System theme switcher (Emerald family, fennec + zellige kept, persisted, no-flash init) `?v=theme1`.

