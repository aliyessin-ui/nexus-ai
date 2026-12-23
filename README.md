# Nexus AI

**Your AI. Your workforce.**

وكيل ذكي يساعدك تبحث، تحلل، تكتب وتنفذ المهام.

Nexus AI is an open-source, phone-first AI agent dashboard you can self-host.
Everyone gets every feature — there are no paid tiers in this edition.

Live demo: https://nexus-ai-hosted-production.up.railway.app/
(the demo uses your own API key, BYOK, and never stores it)

## Features

- Four agents: **Research**, **AI Chat**, **Automation**, **Coding**
  (small cards inside **Advanced**, with provider + API key fields)
- Flat fennec / Algerian zellige interface, Settings slide-out drawer
- **77 languages** listed in the drawer (18 shown, "+59 more" expands);
  write in any language or dialect and Nexus answers in the same language —
  no language selector. Quality depends on the model you choose.
- Free accounts with persistent storage, header avatar when signed in
- Multi-provider AI: Poe, OpenAI, OpenRouter, Groq, DeepSeek, local Ollama,
  or any custom OpenAI-compatible endpoint — server env keys or visitor BYOK
  (request-only, never stored, logged, or returned)
- Web search for Research (Tavily / Brave) with numbered sources
- Tools: GitHub read-only lookup, RSS/Atom reader (SSRF-guarded),
  image generation, confirmed Telegram send, confirmed webhook send
- Task history in the browser, search/filter, copy/delete
- Zero dependencies: Node.js 18+ built-ins only

## Quick start

```bash
git clone https://github.com/aliyessin-ui/nexus-ai.git
cd nexus-ai
POE_API_KEY=your-key npm start
# open http://localhost:3000
```

Set at least one provider key (see `.env.example` for every variable).
The server reads real environment variables; it does not load `.env` itself.
Never commit real keys.

Without a server provider key, visitors can still use the site with their
own key (BYOK) in Advanced. Anonymous use of an operator-funded provider
is off unless `DEMO_OPERATOR_FUNDED=true`.

## Accounts & storage

Accounts are stored in a JSON file (`DATA_FILE`, default
`data/nexus-hosted.json`; on Railway use a Volume mounted at `/data` with
`DATA_FILE=/data/nexus-hosted.json`). Passwords are scrypt-hashed, sessions
are hashed tokens in HttpOnly cookies, and forms are CSRF-protected.
See `RAILWAY-SETUP.md` for the phone-friendly Railway walkthrough.
`GET /api/health` reports whether the store is writable.

## Configuration

See `.env.example`. Highlights: provider keys (`POE_API_KEY`,
`OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`,
`AI_API_KEY`, `OLLAMA_MODEL`), search (`TAVILY_API_KEY`,
`BRAVE_SEARCH_API_KEY`), tools (`GITHUB_TOKEN`, `TELEGRAM_BOT_TOKEN` +
`TELEGRAM_CHAT_ID`, `WEBHOOK_URL`, `IMAGE_MODEL`), and server settings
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

Keys stay on the server and never reach the browser. Telegram/webhook/image
actions always ask for confirmation first. If you deploy publicly with an
operator-funded provider, anyone can spend your provider credits — keep
`DEMO_OPERATOR_FUNDED=false` unless you accept that. See `SECURITY.md`.

## Roadmap & feedback

See `ROADMAP.md`. Ideas and bug reports are welcome via GitHub Issues —
never post API keys, tokens, or personal data.

## License

MIT — see `LICENSE`.


## JellyKit, Metricool and OpenClaw connectors

- **JellyKit** (no key): search free browser tools from the Tools section.
  Nexus talks server-side to the fixed JellyKit MCP endpoint
  (`https://jellykit.net/api/mcp`); only the search words are sent.
- **Metricool** (optional): list brands and scheduled posts, and schedule
  a post (draft by default; auto-publish needs the confirm box ticked).
  Requires a Metricool **Advanced/Custom** plan for API access and the
  server variables `METRICOOL_TOKEN`, `METRICOOL_USER_ID`,
  `METRICOOL_BLOG_ID`. The token stays on the server.
- **OpenClaw** (optional AI provider): run your own OpenClaw gateway,
  enable its OpenAI-compatible HTTP API, and set `OPENCLAW_BASE_URL`
  (for example `http://127.0.0.1:18789/v1`), `OPENCLAW_TOKEN` and
  optionally `OPENCLAW_MODEL`. It then appears in the provider picker.
  The gateway URL is operator-configured only; visitors cannot supply it.
