# Sahbi AI Roadmap

Sahbi AI is still being developed. This roadmap shows the direction, not
promised dates. Feedback, ideas and suggestions are welcome — open an
[Issue](https://github.com/aliyessin-ui/sahbi-ai/issues) and tell us what
would help you most.

> مازال نطوّرو في Sahbi AI. هذي الخطة تبين الاتجاه برك، ماشي وعود بتواريخ.
> نرحبو بأي آراء ولا اقتراحات للتطوير في GitHub Issues.

## Done

- **v0.1.0** — Phone-first dashboard with Research, AI Chat, Automation and
  Coding agents, local history, Arabic subtitles and RTL support.
- **v0.2.0** — Connectors: multi-provider AI (Poe, OpenAI, OpenRouter, Groq,
  DeepSeek, Ollama, custom), Tavily/Brave web search with citations,
  reader, optional image generation, and a connectors dashboard.
- **v0.3.0** — Synced with the hosted interface: flat fennec/zellige design,
  Settings drawer, 77 languages with automatic same-language replies,
  accounts with persistent storage. Everyone gets every feature; no
  paid-tier code in this edition.
- **Since 0.3.0 (in the tree, see CHANGELOG "Unreleased")** — phone tools,
  agent memory, sandboxed code runner, Design System, automation
  workflows and scheduled tasks (in-app inbox), Voice Studio, 27
  Engineering Skills workflows, stronger files (DOCX/XLSX/PDF extraction,
  OCR on your own key, exports), fuller Coding (multi-file projects, ZIP,
  GitHub writes with your token + confirmation), installable PWA with
  offline shell, Gmail + Google Calendar OAuth (env-gated, per-user),
  CAPTCHA (env-gated Turnstile), email verification/password reset via
  Resend (env-gated), opt-in TOTP MFA, SQLite store adapter (JSON stays
  default), DNS-pinned fetch / SSRF hardening, and RAG — chat with your
  documents (on-device BM25 keyword search, Arabic normalization,
  documents never leave the phone except the excerpts you send).
- **v0.4.0** — MCP connectors (Streamable HTTP, per-user BYOK): paginated
  `tools/list`, JSON + SSE-framed responses, and tool calls that require
  the account password plus MFA and a one-use approval bound to the exact
  call. SSRF pinned-fetch fixes; CI on Node 22.
- **v0.5.0** — Passkeys/WebAuthn, session hardening, store encryption at
  rest + key rotation, MFA recovery hardening, scrypt OWASP parameters,
  rebrand to Sahbi AI, EN/AR/Darija UI, audit fixes (full syntax check,
  WebAuthn fuzz tests, server.js module split, shared SQLite rate limits).
- **Fixes included in 0.5.0** — OCR spends the user's key, email
  link poisoning fix, MFA change/replay hardening, scheduler run locks
  and missed-run reporting, email failure visibility, service-worker
  shell/update fixes, RAG Arabic/storage/multi-tab fixes, dead-code
  cleanup. MCP SSE/pagination/confirmation binding re-verified with
  tests (issue #25).

## Next candidates (honest status, no dates)

These are directions being explored, in no fixed order. None is promised:

- **Embeddings for RAG** — semantic search instead of BM25 keywords only.
  Needs a model/key story that keeps documents on-device and free;
  keyword search stays until that is solved honestly.
- **Web Push notifications** — scheduled results when the app is fully
  closed. Needs VAPID keys and server-side subscription storage; today
  notifications are local/opt-in only.
- **End-to-end tests** — a real browser-driven pass over the phone UI.
  Today coverage is unit/integration tests plus a smoke test; visual
  phone confirmation is still manual.
- **Store scaling** — Postgres/multi-instance persistence. Deferred: the
  JSON/SQLite adapters fit a single self-hosted instance, and scaling
  the store is not the bottleneck yet.
- Streaming responses, more AI/search providers behind the same
  connector pattern, accessibility and keyboard-navigation improvements,
  deployment guides for specific hosts.

## How to influence this roadmap

- [First impressions / أول انطباع](https://github.com/aliyessin-ui/sahbi-ai/issues/1)
  — install friction and first look.
- [Which feature should come next? / واش الميزة الجاية؟](https://github.com/aliyessin-ui/sahbi-ai/issues/2)
  — vote or suggest.
- [Phone UX problems / مشاكل تجربة التلفون](https://github.com/aliyessin-ui/sahbi-ai/issues/3)
  — layout, speed, Arabic/RTL issues on your phone.
- Open a **feature request**, **connector request** or **bug report** for
  anything else.
- Star the repository if the project helps you — it tells us to keep going.

Please never post API keys, tokens or personal data in an issue.
