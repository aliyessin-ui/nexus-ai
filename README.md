# Nexus AI

**Your AI. Your Digital Workforce.**

وكيل ذكي كيساعدك تبحث، تحلل، تكتب وتنفذ المهام.

Nexus AI is a small, open-source, phone-first dashboard with four AI agents:

| Agent | Arabic | What it does |
|---|---|---|
| **Research Agent** | البحث والتحليل | Research and analysis, with honest limits (see below) |
| **AI Chat** | محادثة ذكية | Writing, translating, summarising, brainstorming |
| **Automation** | تنفيذ المهام | Step-by-step execution plans and checklists |
| **Coding Agent** | كتابة البرمجيات | Code in copyable blocks, with beginner-friendly explanations |

It works in Algerian Arabic dialect, Arabic, French, and English — the agent
replies in the language you write in, and Arabic text is displayed right-to-left.

The whole app is **zero-dependency Node.js**: no `npm install`, no build step.
It talks to any **OpenAI-compatible** chat API (Poe by default) through a small
server-side proxy, so your API key never reaches the browser.

## ملخص بالعربية

Nexus AI لوحة تحكم مفتوحة المصدر فيها أربعة وكلاء ذكاء اصطناعي: البحث والتحليل،
المحادثة الذكية، تنفيذ المهام، وكتابة البرمجيات. تخدم بالدارجة الجزائرية والعربية
والفرنسية والإنجليزية، ومصممة للهاتف أولاً. ما تحتاج حتى مكتبة خارجية: غير
Node.js ومفتاح API تاعك. المفتاح يبقى في السيرفر وما يبانش في المتصفح،
والتاريخ يتخزن غير في متصفحك. وكيل البحث ما عندوش بحث مباشر في الويب،
لذا ما يخترعش مصادر، ووكيل Automation يدير خطط خطوة بخطوة ويعلّم أي خطوة
خارجية تحتاج موافقتك قبل التنفيذ.

## Features

- Dark, premium, phone-first UI with English headings and Arabic subtitles
- Four agent cards + task composer + quick starters (starters only fill the box)
- Agent-specific system prompts (research honesty, automation approval gates,
  copyable code)
- History saved in your browser's `localStorage`: search, filter by
  agent/status, reopen, copy, delete
- Server-side API proxy: key stays secret, request validation, body-size
  limit, upstream timeout, no logging of prompts or keys
- Works with Poe, OpenAI, or any OpenAI-compatible endpoint

## Requirements

- [Node.js](https://nodejs.org/) **18 or newer** (uses built-in `fetch`)
- An API key for an OpenAI-compatible provider (for example a
  [Poe API key](https://poe.com/api/keys))

> Each agent run calls your AI provider and may spend points/credits on
> **your** account. The UI itself is free to open and browse.

## Quick start

```bash
git clone https://github.com/aliyessin-ui/nexus-ai.git
cd nexus-ai

# Configure your key (never commit a real key)
export AI_API_KEY="your-api-key-here"

npm start
# Nexus AI running at http://localhost:3000
```

Open <http://localhost:3000>, pick an agent, write a task, tap **Run agent**.

On Windows PowerShell:

```powershell
$env:AI_API_KEY = "your-api-key-here"
npm start
```

If `AI_API_KEY` is missing, the UI still loads and shows a warning; agent runs
return a clear configuration error and nothing is sent to any provider.

## Environment variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `AI_API_KEY` | **Yes** | — | API key for your AI provider. Server-side only. |
| `AI_BASE_URL` | No | `https://api.poe.com/v1` | OpenAI-compatible base URL (no trailing slash needed). |
| `AI_MODEL` | No | `assistant` | Model id. `assistant` is a Poe model; change it for other providers. |
| `PORT` | No | `3000` | Port the server listens on. |

Copy `.env.example` to `.env` as a reference for your deployment platform.
Note: the server reads real environment variables; it does not load `.env`
files by itself (zero dependencies). Most hosts (Railway, Render, Fly.io,
a VPS with systemd, etc.) let you set these variables in their dashboard.

### Provider examples

**Poe** (default — one key, many models):

```bash
export AI_API_KEY="your-poe-api-key"
export AI_BASE_URL="https://api.poe.com/v1"
export AI_MODEL="assistant"        # or another Poe model id you have access to
npm start
```

**OpenAI**:

```bash
export AI_API_KEY="your-openai-api-key"
export AI_BASE_URL="https://api.openai.com/v1"
export AI_MODEL="gpt-4o-mini"
npm start
```

**Any other OpenAI-compatible provider**: set `AI_BASE_URL` to its
OpenAI-compatible endpoint and `AI_MODEL` to a model id it offers.

## Deployment notes

- It is a plain Node.js HTTP server: `node server.js` (or `npm start`).
- Set the environment variables above on your host; never bake a key into code
  or commit it to git. `.env` is already in `.gitignore`.
- Put it behind HTTPS (your host's TLS or a reverse proxy) if it is public.
- There is no user authentication built in. If you deploy it publicly, anyone
  who can open the page can spend your API points/credits. For a public
  deployment, add authentication/rate limiting in front of it, or keep it
  private (local network / VPN / password-protected host).
- History is per-browser (`localStorage`); there is no database and no
  account system. Clearing browser data clears history.

## Limitations (honest ones)

- **Research Agent has no live web search.** Without a search provider it
  cannot browse or verify today's facts. It is instructed to say so, never
  fabricate sources/citations/URLs, separate known facts from uncertainty,
  and suggest search queries you can run to verify. Answers can still be
  wrong — verify important facts yourself.
- **Automation does not execute external actions.** It produces step-by-step
  plans/checklists and marks anything external (posting, sending, spending,
  deleting, contacting people) with `[NEEDS APPROVAL]`. It must never claim
  an external action was done. You stay in control.
- **One prompt at a time.** No streaming and no multi-turn memory between
  runs; each run is independent (history is for reading/copying).
- Model quality, speed, and cost depend entirely on the provider and model
  you configure.

## Project structure

```text
nexus-ai/
├── package.json          # zero dependencies, Node >= 18
├── server.js             # static files + /api/health + /api/chat proxy
├── public/
│   ├── index.html        # dashboard markup
│   ├── styles.css        # dark phone-first styling
│   └── app.js            # agents, composer, localStorage history
├── .env.example          # configuration template (no real keys)
├── README.md
├── CONTRIBUTING.md
├── SECURITY.md
└── LICENSE               # MIT
```

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).
Good first ideas: streaming responses, an optional web-search provider for
the Research Agent, more languages, or accessibility improvements.

## Licence

[MIT](LICENSE) © 2026 aliyessin-ui. You may use, copy, modify, and sell this
software, including commercially, as long as the copyright and licence notice
are kept.
