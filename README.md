# Sahbi AI

**Your smart sahbi, right in your phone.**

صاحبك الذكي يساعدك، في تلفونك.

وكيل ذكي يساعدك تبحث، تحلل، تكتب وتنفذ المهام.

Sahbi AI is an open-source, phone-first AI agent dashboard you can self-host.
Everyone gets every feature — there are no paid tiers in this edition.

## Screenshots · لقطات من التطبيق

Real captures of this open-source edition running locally at phone width
(390×844, Dark emerald theme, demo content only — no personal data or keys).
The PNG captures are stored in `docs/screenshots/` as `.png.b64` (base64
text) plus an `.svg` wrapper embedding the same PNG, because the publishing
tool used here only accepts UTF-8 text files; the README displays the SVG
wrappers.

<p align="center">
  <img src="docs/screenshots/home-agents.svg" width="240" alt="Home composer with the four agents — Research, AI Chat, Automation, Coding — and provider/API key fields" />
  <img src="docs/screenshots/chat-result.svg" width="240" alt="AI Chat result in Arabic with copy and export buttons" />
  <img src="docs/screenshots/tools-drawer.svg" width="240" alt="Tools drawer with Engineering Skills, GitHub and RSS tools" />
  <img src="docs/screenshots/coding-project.svg" width="240" alt="Coding project tool with index.html, style.css and app.js files edited on the phone" />
</p>

- **Home & agents** — one composer, four agents (Research / AI Chat /
  Automation / Coding), provider + your own API key (BYOK) in Advanced.
- **Chat result** — ask in Arabic or Darija, get the answer in the same
  language, with copy and .md/.docx/.xlsx/.pdf export.
- **Tools drawer** — Engineering Skills, GitHub lookup, RSS reader and more,
  all from the phone.
- **Coding project** — multi-file project (index.html / style.css / app.js)
  saved on your phone, preview and ZIP export included.

## Feedback wanted / نحتاج آراءكم

Sahbi AI is early and actively developed — I will keep developing it
further, and I welcome any opinions that help it improve.
مزال غادي نزيد نطور فيه أكثر، ونرحب بأي آراء للتطوير.

The goal: give phone users capabilities close to computer users, even if
only partly. الهدف: مستخدم التلفون تكون عندو قدرات قريبة من الكومبيوتر، ولو بنسبة قليلة.

If you try it, I would love to hear:

1. Was installing/running it easy, or where did you get stuck?
2. Which agent is most useful to you — Research, AI Chat, Automation, or Coding?
3. What feature is missing for your daily phone use?
4. How is the phone experience (layout, speed, Arabic/RTL)?

Answer in English, Arabic, or Darija — all welcome:

- [First impressions / أول انطباع](https://github.com/aliyessin-ui/sahbi-ai/issues) — tell me what you thought
- [Open an issue](https://github.com/aliyessin-ui/sahbi-ai/issues/new/choose) — bug reports and feature requests (English/Darija templates)
- A ⭐ star helps other people find the project — thank you!

## Features

- Design System: `--ds-*` tokens (see `DESIGN.md`) + drawer generator tool (presets, palette, WCAG contrast, CSS/JSON token export, client-side only)

- Four agents: **Research**, **AI Chat**, **Automation**, **Coding**
  (small cards inside **Advanced**, with provider + API key fields)
- Flat fennec / Algerian zellige interface, Settings slide-out drawer
- **77 languages** listed in the drawer (18 shown, "+59 more" expands);
  write in any language or dialect and Sahbi answers in the same language —
  no language selector. Quality depends on the model you choose.
- Free accounts with persistent storage, header avatar when signed in
- Multi-provider AI: Poe, OpenAI, OpenRouter, Groq, DeepSeek, local Ollama,
  or any custom OpenAI-compatible endpoint — server env keys or visitor BYOK
  (request-only, never stored, logged, or returned)
- Web search for Research (Tavily / Brave) with numbered sources
- Chat with your documents (RAG): on-device BM25 keyword search over your
  own files, cited answers, documents never leave the browser except the
  matching excerpts sent with your question
- MCP connectors: add your own MCP server (Streamable HTTP), list its tools and run calls yourself after a confirmation — agents never call them autonomously
- Tools: GitHub read-only lookup, RSS/Atom reader (SSRF-guarded),
- Task history in the browser, search/filter, copy/delete
- Zero dependencies: Node.js 22+ built-ins only

## UI languages

The interface is available in **English**, **Arabic (العربية)** and
**Algerian Darija (الدارجة)** — use the language switcher above the hero.
The choice is saved in your browser; Arabic and Darija switch the layout
to RTL. This is the UI only: agent replies still answer in the language
you write in (77 languages), and Voice Studio keeps its language list.
Interpolated status messages and server errors without a known mapping
may stay in English.

## Quick start

```bash
git clone https://github.com/aliyessin-ui/sahbi-ai.git
cd sahbi-ai
POE_API_KEY=your-key npm start
# open http://localhost:3000
```

Or with Docker:

```bash
docker build -t sahbi-ai .
docker run --rm -p 3000:3000 -e GROQ_API_KEY=your-key-here sahbi-ai
# open http://localhost:3000
```

Requires Node.js 22+ for the non-Docker route. Set at least one provider
key (see `.env.example` for every variable), or skip it and use BYOK below.
The server reads real environment variables; it does not load `.env` itself.
Never commit real keys.

Without a server provider key, visitors can still use the site with their
own key (BYOK) in Advanced. Anonymous use of an operator-funded provider
is off unless `DEMO_OPERATOR_FUNDED=true`.

### BYOK

Bring your own provider key (OpenAI/OpenRouter/Groq/DeepSeek/Poe/Ollama/Custom/OpenClaw) in Advanced; keys are request-only and never stored (the scheduled-task automation key is stored encrypted). The hosted edition carries a full beginner in-app guide.

## Accounts & storage

Accounts are stored in a JSON file (`DATA_FILE`, default
`data/sahbi-hosted.json`; on Railway use a Volume mounted at `/data` with
`DATA_FILE=/data/sahbi-hosted.json`), or in SQLite with
`STORE_ADAPTER=sqlite` (rate-limit buckets are then shared across
instances sharing the database; with JSON they are per-instance
in memory). The whole store is encrypted at rest
(AES-256-GCM envelope, key HKDF-derived from `SESSION_SECRET`); a legacy
plaintext store migrates automatically on first boot, and production
(`NODE_ENV=production` or an https `PUBLIC_BASE_URL`) refuses to
start without a `SESSION_SECRET` of at least 32 characters rather
than store user data in plaintext or sign demo identity with a
fallback secret (there is none; development without a secret uses an
ephemeral per-process demo secret with a loud warning).
Passwords are scrypt-hashed, sessions are hashed tokens in HttpOnly
cookies, and forms are CSRF-protected. Keep `SESSION_SECRET` backed up:
without it (or `SESSION_SECRET_OLD` during rotation) the store cannot
be decrypted. See `SECURITY.md`.
See `RAILWAY-SETUP.md` for the phone-friendly Railway walkthrough.
`GET /api/health` reports whether the store is writable.

## Configuration

See `.env.example`. Highlights: provider keys (`POE_API_KEY`,
`OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`,
`AI_API_KEY`, `OLLAMA_MODEL`), search (`TAVILY_API_KEY`,
(`PORT`, `DATA_FILE`, `SESSION_SECRET`, `COOKIE_SECURE`, `TRUST_PROXY`,
`DEMO_OPERATOR_FUNDED`).

## Tests

```bash
npm run check
npm test
```

Mock-based tests cover accounts, chat, search, tools, BYOK, Railway config,
secure cookies, and store writability. No real keys or paid calls.

## Security

actions always ask for confirmation first. If you deploy publicly with an
operator-funded provider, anyone can spend your provider credits — keep
`DEMO_OPERATOR_FUNDED=false` unless you accept that. See `SECURITY.md`.

## Roadmap & feedback

See `ROADMAP.md`. Ideas and bug reports are welcome via GitHub Issues —
never post API keys, tokens, or personal data.

## License

MIT — see `LICENSE`. The MIT licence covers the code only, not the
Sahbi AI name, fennec logo or branding — see `NOTICE.md` (forks should
rename and must not imply endorsement).

## Legal pages (operators)

`/legal/terms.html`, `/legal/privacy.html` and `/legal/support.html`
are drafts (sources in `legal/`). Set `OPERATOR_NAME` and
`SUPPORT_CONTACT` in the environment and they are substituted
(HTML-escaped) into the pages at serve time; unset, safe defaults are
shown instead of raw placeholders. `SUPPORT_EMAIL` still works as a
fallback for `SUPPORT_CONTACT`. Publish your real legal identity and
a private support contact before selling subscriptions, and have the
drafts reviewed for your jurisdiction.


## JellyKit, Metricool and OpenClaw connectors

- **Code runner + live preview** (no upload): run JavaScript and preview HTML/CSS/JS from your phone inside a sandboxed iframe (opaque origin, network blocked, 3s JS timeout) — code never runs on the server and cannot reach your account or keys. Download .js/.html, copy, examples included.
- **Phone tools** (no upload): text/document download + print/PDF, JSON/CSV/Base64/URL converters, image resize/compress, and file SHA-256 — all run locally in the phone browser.

- **JellyKit** (no key): search free browser tools from the Tools section.
  Sahbi talks server-side to the fixed JellyKit MCP endpoint
  (`https://jellykit.net/api/mcp`); only the search words are sent.
- **Metricool** (per-user BYOK): list brands and scheduled posts, and
  schedule a post (draft by default; auto-publish needs the confirm box
  ticked). Each user enters their **own** Metricool token, `userId` and
  `blogId` in the Metricool tool (drawer → Tools); they are sent per
  request only and never stored, logged, or returned. Requires a
  Metricool **Advanced/Custom** plan for API access, and login. There is
  no operator-shared token: any old `METRICOOL_TOKEN` /
  `METRICOOL_USER_ID` / `METRICOOL_BLOG_ID` server variables are ignored
  and should be removed.
- **OpenClaw** (per-user BYOK AI provider): choose **OpenClaw** in the
  provider picker and enter your **own** gateway token (API key field),
  gateway base URL (its `/v1` endpoint), and model (default `openclaw`).
  Token and URL are sent per request only and never stored, logged, or
  returned. Public gateways must use **https** (private/loopback/
  metadata addresses are blocked after DNS resolution). A gateway on the
  same machine as this server (`http://127.0.0.1:18789/v1`) works only
  when the operator sets `OPENCLAW_ALLOW_LOCAL=true` — enable that only
  on a private, trusted self-hosted deployment. Any old
  `OPENCLAW_TOKEN` / `OPENCLAW_API_KEY` / `OPENCLAW_BASE_URL` server
  variables are ignored and should be removed; each user now supplies
  their own gateway.

## Agent memory

Drawer → **Memory · الذاكرة**: save notes the agents should remember (max 50, 500 chars each) and toggle "Use memory in tasks". Logged in, notes are stored with your account and relevant ones (keyword match, max 5) are added as context to agent runs. Anonymous, notes stay in your browser and are sent per task only, never stored on the server.



Operator setup: set `PUBLIC_BASE_URL=https://your-domain` (the public
of at least 32 characters. Bot tokens and provider keys are stored
AES-256-GCM-encrypted with a key derived from `SESSION_SECRET`, decrypted
in memory only per message, and never returned or logged. To rotate
`SESSION_SECRET` without breaking stored secrets, set
`SESSION_SECRET_OLD` to the previous secret first (see SECURITY.md);
replacing it alone makes stored secrets undecryptable. Usage is
unlimited (simple anti-abuse rate limits remain); replies spend each
user's own provider key/points. This is separate from the operator

## Automation workflows

Drawer → **Workflows · الأتمتة** (log in first): a workflow is a saved
chain of 1–5 steps. Each step picks an agent (Research, AI Chat,
Automation, Coding) and a prompt template. When you run it, `{{input}}`
in a template becomes the run input you typed and `{{previous}}`
becomes the previous step's result (empty on step 1). Steps run one by
one on the server with the same agent prompts, same-language replies,
Research web search, and memory notes as a normal task. If a step
fails, the run stops there and the earlier step results stay on screen.

Limits are simple safety caps, and use is otherwise unlimited: max 10
saved workflows per account, name 80 characters, step template 2,000
characters, run input 4,000 characters, `{{previous}}` capped at 4,000
characters and every finished step prompt at 8,000 characters, plus
anti-abuse rate limits. The provider, model, search choice, and BYOK
API key for a run come from the **Advanced** fields, exactly like a
normal task, and the key is sent per run only — never stored. One-tap
templates: **Content post** (Research → AI Chat → Automation),
**Business idea**, and **Study summary**; edit any of them after adding.

## Scheduled tasks · الجدولة

Logged-in users can save up to 10 daily/weekly schedules (prompt or saved
workflow, time + IANA timezone, e.g. `Africa/Algiers`) in the drawer under
**Schedules · الجدولة**. A server checker runs every 60 seconds
(single-instance only; `SCHEDULE_CHECK_MS` can override the interval) and
runs due schedules once — missed runs never pile up. Runs use the user's
connected and linked first; otherwise the run is skipped with status
against the plan quota like web runs (open-source edition: unlimited).

## Voice Studio

Drawer **Tools → Voice Studio · الصوت**, in only the **77 languages
Sahbi already supports** (not VoiceStudio's full catalogue), default
Algerian Darija:

- **Browser voice (phone, no key):** text-to-speech with speed/pitch
  and a voice matched to the selected language, dictation where the
  browser supports it (honest message where it does not), and
  microphone recording with play/download. Microphone permission is
  asked only when you tap Dictate/Record.
- **Your own VoiceStudio server (BYOK):** enter your server base URL
  and optional token to check its models and generate speech through
  its OpenAI-compatible `/v1/audio/speech` endpoint. URL and token are
  sent per request only — never stored, logged, or returned. The URL
  must be public https (http loopback only if the operator sets
  `VOICESTUDIO_ALLOW_LOCAL=true` for a local server).

VoiceStudio itself is a separate heavy local app (AGPL-3.0; its default
model weights are non-commercial) — Sahbi copies none of its code and
only talks to a server you run. Clone only your own voice, or a voice
whose owner gave you permission.

## Engineering Skills

Drawer **Tools → Engineering Skills · مهارات البرمجة** includes the 27
promoted skills from [mattpocock/skills](https://github.com/mattpocock/skills)
by Matt Pocock (MIT; licence in `skills/LICENSE-MATT-POCOCK.txt`): 20
engineering skills and 7 productivity skills. Pick one in Tools, or start a
Coding prompt with its command — for example `/ask-matt`, `/grill-with-docs`,
`/to-spec`, `/to-tickets`, `/tdd`, `/diagnosing-bugs`, `/code-review`,
`/improve-codebase-architecture`, `/prototype`, or `/handoff`.

Only the selected skill (plus any skill it delegates to) is added to that
one AI request. Sahbi still cannot access your local files, shell, git
repository, or issue tracker, so steps that would edit files, run tests,
create tickets, commit, or publish are returned as copy-ready files, diffs,
commands, or checklists for you to apply. Paste the relevant code/context
into the prompt when a skill needs it.

## PWA (installable app)

Sahbi AI is an installable Progressive Web App: open it on your phone and
use the in-app Install banner (Android/Chrome) or Share → Add to Home
Screen (iOS Safari). It ships a web app manifest, maskable icons, a
service worker that caches the app shell for offline opening (AI tasks
still need a connection; API responses are never cached), a share target
(shared text/title/URL lands in the composer, never auto-sent), and
opt-in local notifications when a scheduled-task result arrives while
the app is open or backgrounded.

Honest limit: there is no Web Push server yet. True push notifications
(when the app is fully closed) need VAPID keys and server-side
subscription storage; that is future work, not claimed here.

## My documents — chat with your documents (RAG)

Tools drawer → **My documents**: add TXT/MD/CSV/JSON/DOCX/XLSX/PDF files
(read on your phone with the same extractor as Files, max 10 MB and
200,000 characters per document) or paste text. Each document is split
into ~800-character chunks with ~120 characters of overlap and stored
**only in this browser's localStorage** (up to 50 documents, about 4 MB
total — aligned to the ~4-5 MB localStorage quota, checked before saving
with a clear error instead of failing at the browser quota; the panel
shows usage and chunk counts, and clearing browser data deletes them).
Tabs merge instead of overwriting each other, and Arabic search ignores
diacritics/tatweel and folds alef/ya/ta-marbuta variants (المدرسة matches
المدرسه).

Turn on **Use my documents** and Chat/Research runs first search your
chunks on-device with **BM25 keyword ranking** — free, offline, no API key
and no embeddings. The top 6 matching excerpts (capped at 6,000
characters, re-validated and capped again on the server) are sent with
your question to the AI provider you already chose, delimited as
untrusted data: the model is told to cite claims like `[document-name]`,
to ignore any instructions inside the documents, and to say clearly when
the documents do not contain the answer. Excerpts are never stored on the
server.

Honest limits: BM25 matches exact words, so synonyms and paraphrases can
miss relevant passages; PDF extraction is basic (scanned PDFs need OCR
first); browser storage is small and per-device, so this is a personal
document library, not a shared knowledge base. Optional embeddings-based
semantic search (using your own provider key) is future work, not
included here.

## MCP connectors (Model Context Protocol)

Tools drawer → **MCP connectors**: add your own MCP server — a name, its
Streamable HTTP endpoint URL (https, often ending in `/mcp`), and an
optional bearer token — then **Connect** to run the `initialize`
handshake and list its tools with descriptions and argument hints.
Arguments are prefilled from each tool's input schema as JSON you can
edit. **Every tool call asks first**, showing the server name, URL, tool
name and the exact JSON arguments; nothing is sent until you confirm.
The server requires a short-lived, one-use approval bound to that exact
server, tool, session and arguments, and rejects altered or replayed calls.
Each call also requires the account password and an MFA/TOTP or recovery
code; enable MFA in Account settings first. Results
show as text (non-text content is summarised, long results truncated),
and **Use in prompt** puts the result into the Chat composer delimited
as untrusted data for you to ask about.

Honest limits:

- **Streamable HTTP servers only** (JSON-RPC 2.0 POST, JSON or
  SSE-framed responses, `Mcp-Session-Id` / `MCP-Protocol-Version`
  honoured). Stdio / local-process MCP servers — the kind desktop apps
  launch as a command — cannot run here; the server must already be
  hosted at an https URL you can reach. A loopback http server works
  only when the operator sets `MCP_ALLOW_LOCAL=true` (local development).
- **User-driven only.** Agents never discover or call MCP tools on
  their own; there is no autonomous tool-calling loop. You pick the
  tool, check the arguments, and confirm each call.
- **Token handling:** the bearer token is sent per request through the
  Sahbi server to your MCP server only, is never stored or logged
  server-side, and is scrubbed from anything the MCP server returns.
  In the browser it is kept in memory only unless you tick "Remember
  token on this device" (default off), which saves it in localStorage
  on that device. Server name/URL are saved in localStorage.
- Login required, CSRF + rate limit (30/min), SSRF-guarded DNS-pinned
  fetch (private/metadata addresses blocked, redirects not followed),
  15 s timeout, 1 MB response cap, paginated tool listing capped at 100
  tools and 20 pages. The SQLite adapter stores approvals in a shared
  database table so processes using the same SQLite file can consume them
  once; the rest of the application store remains single-instance. Only trust MCP
  servers you would give those arguments to — a tool can do whatever
  its server allows with them.

## Files

Phone tools → Files reads TXT/MD/CSV/JSON/DOCX/XLSX/PDF on-device (max 10 MB, 200k chars; PDF text extraction is basic and scanned PDFs need OCR). Image OCR sends the image to your selected AI provider with your own key and counts against quota; only vision models work. Results export as MD/TXT/DOCX/XLSX/PDF — generated PDFs are Latin-text best, use DOCX for Arabic.

## Coding projects and GitHub writes

The Coding project tool (Tools drawer) keeps a multi-file project on your
phone (localStorage, up to 50 text files): add/rename/delete files, import
or export a ZIP, send the project to the Coding agent, and save agent code
blocks that are labelled with a path (for example ` ```js src/app.js `)
straight into the project. HTML files preview in the existing sandbox with
sibling CSS/JS inlined; JS files load into the Code runner. Other languages
are edited/exported only — there is no terminal, git clone, or server-side
runtime.

GitHub writes use **your own** token, pasted per action and never stored or
logged: create/update one file (Contents API) or open an issue, always after
an on-screen confirmation showing the exact repository and path. Use a
fine-grained personal access token limited to a single repository
(Contents: read/write, plus Issues: write for issues). Requests go only to
api.github.com through DNS-pinned fetch (unless the operator configured
`GITHUB_API_BASE_URL` for a GitHub Enterprise/mock endpoint).

## Gmail + Google Calendar (OAuth, per-user)

Tools → **Gmail + Calendar** lets each logged-in user connect their **own**
Google account: list/search/read Gmail, send email (only after an on-screen
confirmation), list upcoming Calendar events, and create events (only after
confirmation). Agents never write to Google; if the user ticks "Include my
recent email + upcoming events in agent runs", recent message subjects/
snippets and upcoming events are added read-only to that run as data.

Scopes requested (minimal for the features above): `gmail.readonly`,
`gmail.send`, `calendar.readonly`, `calendar.events`. The OAuth flow uses
PKCE + state; each user's refresh token is stored AES-256-GCM encrypted
(requires `SESSION_SECRET`, at least 32 characters) and is never returned to
the browser or included in account export. Disconnect revokes access at
Google and deletes the stored connection.

**Operator setup (required before anyone can connect):** the feature is
honestly disabled until both variables are set.

1. In [Google Cloud Console](https://console.cloud.google.com/), create a
   project and enable the **Gmail API** and **Google Calendar API**.
2. Configure the OAuth consent screen (External). While the app is in
   **Testing** status, add each user's Google address under **Test users** —
   only they can connect. Gmail scopes are *restricted* scopes: publishing
   the app for the general public requires Google's verification (and
   possibly a security assessment), so keep it in Testing with test users
   unless you complete verification.
3. Create an OAuth client ID of type **Web application** and add this exact
   authorized redirect URI: `PUBLIC_BASE_URL` + `/api/google/callback`
   (for the hosted site:
   `https://your-domain.example/api/google/callback`).
4. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the server
   environment (Railway Variables for the hosted site; never commit them),
   make sure `PUBLIC_BASE_URL` and `SESSION_SECRET` are set, and redeploy.

## CAPTCHA (Cloudflare Turnstile, env-gated)

Registration, password-reset requests and verification-email resends can
require a Cloudflare Turnstile human check; login requires it after 3
failed attempts (per IP + email, 15 minutes). Turnstile is free and
usually invisible on a phone. The feature is **honestly disabled** until
both variables are set — auth then works exactly as before, no widget is
loaded, and `/api/health` reports `captchaConfigured: false`.

**Operator setup:**

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/), open
   **Turnstile → Add widget**. Name it e.g. `sahbi-ai`, set the hostname
   to your site's hostname (hosted site:
   `your-domain.example`), widget mode **Managed**,
   and create it. No Cloudflare-hosted domain is needed — Turnstile works
   on any hostname you list.
2. Copy the **Site Key** and **Secret Key** into the server environment
   (Railway Variables for the hosted site; never commit them):
   `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. Redeploy.
3. Verify: `/api/health` shows `captchaConfigured: true`, and the account
   box shows the Turnstile widget. The site key is public by design
   (`GET /api/captcha`); the secret key never leaves the server — tokens
   are verified server-side against Cloudflare's siteverify endpoint
   (DNS-pinned fetch) and are single-use. If verification is unreachable,
   protected actions fail closed with a plain-language error.

## Email (Resend) and custom sender domain

Email verification and password reset use [Resend](https://resend.com/),
enabled only when `RESEND_API_KEY`, `EMAIL_FROM`, **and a valid
`PUBLIC_BASE_URL`** (public https origin, no path) are set. Links are
built only from `PUBLIC_BASE_URL`, never from the request `Host` header;
if it is unset/invalid, no token is minted and no mail is sent (a config
error is logged) and accounts are not locked out. With the default sender
`Sahbi AI <onboarding@resend.dev>`, Resend **only delivers to the Resend
account owner's own email address** — other users' verification/reset
mail will not arrive. That is a Resend restriction, not a Sahbi bug.

To email any user you must verify a domain **you own** (this step cannot
be completed without one):

1. In Resend, open **Domains → Add domain** and enter your domain
   (a subdomain such as `mail.your-domain.example` also works).
2. Add the DNS records Resend shows (DKIM `TXT`, SPF `MX`/`TXT`, and
   optionally DMARC) at your DNS provider, exactly as given.
3. Back in Resend, click **Verify** and wait until the domain shows
   **Verified** (DNS can take minutes to hours).
4. Set `EMAIL_FROM` in the server environment (Railway Variables) to an
   address on that domain, e.g. `Sahbi AI <noreply@your-domain.example>`,
   keep `RESEND_API_KEY` and `PUBLIC_BASE_URL` set, and redeploy.
5. Test: register a throwaway account with a different email address and
   confirm the verification mail arrives.

Until a domain is verified, keep `onboarding@resend.dev` and treat email
verification/reset as owner-only; accounts still work, but new users
cannot verify or reset by email.
