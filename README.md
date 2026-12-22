# Nexus AI

**Your AI. Your Digital Workforce.**

وكيل ذكي كيساعدك تبحث، تحلل، تكتب وتنفذ المهام.

Nexus AI is a small, open-source, phone-first dashboard with four AI agents
and a connector system:

| Agent | Arabic | What it does |
|---|---|---|
| **Research Agent** | البحث والتحليل | Research and analysis; live web search with citations when a search connector is configured |
| **AI Chat** | محادثة ذكية | Writing, translating, summarising, brainstorming |
| **Automation** | تنفيذ المهام | Step-by-step execution plans and checklists |
| **Coding Agent** | كتابة البرمجيات | Code in copyable blocks, with beginner-friendly explanations |

It works in Algerian Arabic dialect, Arabic, French, and English — the agent
replies in the language you write in, and Arabic text is displayed right-to-left.

The whole app is **zero-dependency Node.js**: no `npm install`, no build step.
All connectors run through a small server-side proxy, so your API keys never
reach the browser.

## ملخص بالعربية

Nexus AI لوحة تحكم مفتوحة المصدر فيها أربعة وكلاء ذكاء اصطناعي: البحث والتحليل،
المحادثة الذكية، تنفيذ المهام، وكتابة البرمجيات. تخدم بالدارجة الجزائرية والعربية
والفرنسية والإنجليزية، ومصممة للهاتف أولاً. ما تحتاج حتى مكتبة خارجية: غير
Node.js ومفاتيح الخدمات اللي حاب تربطها. تقدر تربط Poe ولا OpenAI ولا OpenRouter
ولا Groq ولا DeepSeek ولا Ollama المحلي، وزيد بحث الويب (Tavily / Brave) باش
وكيل البحث يجيب مصادر حقيقية، وGitHub للقراءة، وTelegram وWebhook للإرسال بعد
موافقتك، وقارئ RSS، وتوليد الصور. المفاتيح تبقى في السيرفر وما تبانش في
المتصفح، والتاريخ يتخزن غير في متصفحك. وكيل Automation يدير خطط خطوة بخطوة
ويعلّم أي خطوة خارجية تحتاج موافقتك قبل التنفيذ.

## Connectors

Configure only what you want, with server environment variables. The
**Connectors** section in the UI shows what is configured (never key values).

| Connector | Environment variables | Notes |
|---|---|---|
| **Poe** | `POE_API_KEY`, `POE_MODEL` (default `assistant`), `POE_BASE_URL` | One key, many models. Runs spend Poe points. |
| **OpenAI** | `OPENAI_API_KEY`, `OPENAI_MODEL` (default `gpt-4o-mini`), `OPENAI_BASE_URL` | Runs spend OpenAI credits. |
| **OpenRouter** | `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_BASE_URL` | Model ids like `openai/gpt-4o-mini`. |
| **Groq** | `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_BASE_URL` | Fast open models. |
| **DeepSeek** | `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL`, `DEEPSEEK_BASE_URL` | |
| **Ollama (local)** | `OLLAMA_MODEL` (enables it), `OLLAMA_BASE_URL` (default `http://127.0.0.1:11434/v1`) | No key, no cloud cost. Needs Ollama running. |
| **Custom** | `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL` | Any OpenAI-compatible endpoint. Backward compatible with v0.1. |
| **Tavily search** | `TAVILY_API_KEY` | Live web search + citations for Research. |
| **Brave search** | `BRAVE_SEARCH_API_KEY` | Live web search + citations for Research. |
| **GitHub** | `GITHUB_TOKEN` (optional) | Read-only repo / issues / PRs lookup. Public repos need no token. |
| **Telegram** | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | "Send to Telegram" button on a result. Always asks first. |
| **Webhook** | `WEBHOOK_URL`, `WEBHOOK_SECRET` (optional) | POST a saved result as JSON. Always asks first. |
| **RSS / Atom** | — | Paste a public feed URL. Private/local addresses are blocked. |
| **Image generation** | `IMAGE_MODEL` + `OPENAI_API_KEY` or `AI_API_KEY` | May cost money. Always asks first. |

Pick the AI provider and model in the composer; unconfigured providers are
shown disabled with setup hints. The browser can never supply keys or upstream
URLs — endpoints come from the server environment only.

### Research with live search

When Tavily or Brave is configured and web search is on (Auto), the Research
Agent fetches sources server-side, answers with inline citations like `[1]`,
and appends a numbered source list with URLs. Without a search connector it
keeps the honest no-live-search behaviour: it says so, never fabricates
sources, and suggests search queries to verify facts.

### Explicit-send connectors

Telegram and webhook sends — and image generation — only happen when you tap
the button **and confirm**. Nothing is ever sent automatically. The webhook
payload is JSON: `{ source, version, sentAt, task: { agent, provider, model,
prompt, result, createdAt } }`, with an `X-Nexus-Secret` header when
`WEBHOOK_SECRET` is set.

## Features

- Dark, premium, phone-first UI with English headings and Arabic subtitles
- Four agent cards + task composer + quick starters (starters only fill the box)
- Provider/model picker and web-search toggle in the composer
- Connectors dashboard: configured/not configured + setup hints
- Tools: GitHub lookup, RSS/Atom reader, image generation
- Agent-specific system prompts (research honesty/citations, automation
  approval gates, copyable code)
- History saved in your browser's `localStorage`: search, filter by
  agent/status, reopen, copy, delete
- Server-side proxy: keys stay secret, request validation, body-size limits,
  upstream timeouts, no logging of prompts or keys, SSRF guards

## Requirements

- [Node.js](https://nodejs.org/) **18 or newer** (uses built-in `fetch`)
- At least one AI provider (for example a [Poe API key](https://poe.com/api/keys),
  an OpenAI key, or a local Ollama model)

> Each agent run calls your AI provider and may spend points/credits on
> **your** account. Search, Telegram, webhook and image actions may also cost
> money or quota on your accounts. The UI itself is free to open and browse.

## Quick start

```bash
git clone https://github.com/aliyessin-ui/nexus-ai.git
cd nexus-ai

# Configure a provider (never commit a real key)
export POE_API_KEY="your-poe-api-key-here"

npm start
# Nexus AI running at http://localhost:3000
```

Open <http://localhost:3000>, pick an agent and provider, write a task, tap
**Run agent**.

More examples:

```bash
# OpenAI + Tavily live search + Telegram sends
export OPENAI_API_KEY="your-openai-api-key-here"
export TAVILY_API_KEY="your-tavily-api-key-here"
export TELEGRAM_BOT_TOKEN="your-telegram-bot-token-here"
export TELEGRAM_CHAT_ID="your-telegram-chat-id-here"
npm start

# Fully local with Ollama (no cloud key)
ollama pull llama3.1
export OLLAMA_MODEL="llama3.1"
npm start
```

On Windows PowerShell, set variables with `$env:POE_API_KEY = "..."`.

If no AI provider is configured, the UI still loads and shows a warning;
agent runs return a clear configuration error and nothing is sent anywhere.

## Environment variables

See [`.env.example`](.env.example) for the full annotated list. Highlights:

| Variable | Default | Description |
|---|---|---|
| `POE_API_KEY` / `OPENAI_API_KEY` / `OPENROUTER_API_KEY` / `GROQ_API_KEY` / `DEEPSEEK_API_KEY` / `AI_API_KEY` | — | Provider keys (server-side only). |
| `*_MODEL` | per provider | Default model id for that provider. |
| `*_BASE_URL` | per provider | OpenAI-compatible base URL override (server-side only). |
| `OLLAMA_MODEL` | — | Setting this enables the local Ollama provider. |
| `TAVILY_API_KEY`, `BRAVE_SEARCH_API_KEY` | — | Live web search for Research. |
| `GITHUB_TOKEN` | — | Optional; private repos / higher GitHub limits. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | — | Telegram send connector. |
| `WEBHOOK_URL`, `WEBHOOK_SECRET` | — | Webhook send connector. |
| `IMAGE_MODEL` | — | Enables image generation (e.g. `gpt-image-1`). |
| `PORT` | `3000` | Port the server listens on. |

Copy `.env.example` to `.env` as a reference for your deployment platform.
Note: the server reads real environment variables; it does not load `.env`
files by itself (zero dependencies). Most hosts (Railway, Render, Fly.io,
a VPS with systemd, etc.) let you set these variables in their dashboard.

Advanced/testing overrides (server environment only): `TAVILY_BASE_URL`,
`BRAVE_SEARCH_BASE_URL`, `GITHUB_API_BASE_URL` (GitHub Enterprise),
`TELEGRAM_API_BASE_URL`, and `RSS_ALLOW_PRIVATE=true` for local feed
development (**unsafe in production** — it disables the RSS SSRF guard).

## Deployment notes

- It is a plain Node.js HTTP server: `node server.js` (or `npm start`).
- Set environment variables on your host; never bake a key into code or
  commit it to git. `.env` is already in `.gitignore`.
- Put it behind HTTPS if it is reachable beyond your own machine.
- **There is no user authentication built in.** If you deploy it publicly,
  anyone who can open the page can spend your AI/search/image credits and
  trigger your Telegram/webhook sends (the confirmation dialog only protects
  against accidents, not strangers). For a public deployment, add
  authentication/rate limiting in front of it, or keep it private
  (local network / VPN / password-protected host).
- History is per-browser (`localStorage`); there is no database and no
  account system. Clearing browser data clears history.

## Limitations (honest ones)

- **Research search needs a search key.** Without Tavily/Brave it cannot
  browse or verify today's facts, and says so instead of inventing sources.
  With search, citations point to fetched sources, but answers can still be
  wrong — verify important facts yourself.
- **Automation does not execute external actions** by itself. It produces
  plans/checklists and marks external steps `[NEEDS APPROVAL]`. The only
  real sends are the explicit, confirmed Telegram/webhook buttons.
- **Gmail / Google Calendar are not included.** They need a user-owned OAuth
  app and consent flow, which cannot be safely bundled without your own
  credentials and deployment setup.
- **One prompt at a time.** No streaming and no multi-turn memory between
  runs; each run is independent (history is for reading/copying).
- RSS fetching blocks private/local addresses and non-standard ports, with
  redirect re-checks, but DNS-rebinding (TOCTOU) cannot be fully eliminated
  in a zero-dependency app — see [SECURITY.md](SECURITY.md).
- Model quality, speed, and cost depend entirely on the providers you
  configure.

## Project structure

```text
nexus-ai/
├── package.json          # zero dependencies, Node >= 18
├── server.js             # static files + connector proxy APIs
├── public/
│   ├── index.html        # dashboard markup
│   ├── styles.css        # dark phone-first styling
│   └── app.js            # agents, connectors UI, tools, history
├── .env.example          # configuration template (no real keys)
├── README.md
├── CONTRIBUTING.md
├── SECURITY.md
└── LICENSE               # MIT
```

API routes: `GET /api/health`, `GET /api/connectors`, `POST /api/chat`,
`GET /api/github?owner=…&repo=…`, `POST /api/telegram`, `POST /api/webhook`,
`POST /api/rss`, `POST /api/image`.

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
Good first ideas: streaming responses, more search providers, OAuth
connectors done safely, more languages, or accessibility improvements.

## Licence

[MIT](LICENSE) © 2026 aliyessin-ui. You may use, copy, modify, and sell this
software, including commercially, as long as the copyright and licence notice
are kept.
