# Changelog

- Added OpenClaw, Metricool and JellyKit connectors: JellyKit free MCP
  tool search (fixed host, no key), Metricool brands/scheduled
  posts/schedule (server-env token, login + CSRF + rate limit, draft by
  default, confirm before auto-publish), and OpenClaw as an
  operator-configured OpenAI-compatible AI provider. Connector chips
  added; cache-bust bumped.

## Unreleased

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
  Telegram, webhook, and image tools, with unlimited task usage
  (simple anti-abuse rate limits remain).
- Removed the hosted edition's paid-tier code, pages, and setup docs.

## 0.2.0

- Multi-provider AI, Tavily/Brave web search with sources, GitHub read-only
  connector, confirmed Telegram/webhook sends, RSS/Atom reader with SSRF
  guard, and optional image generation.
- Connectors dashboard, history search/filter, Arabic subtitles and RTL.

## 0.1.0

- Initial open-source release: four agents, phone-first dashboard,
  OpenAI-compatible provider proxy, local history.
