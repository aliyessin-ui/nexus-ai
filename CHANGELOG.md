# Changelog

## 0.2.0

- Multi-provider AI connectors: Poe, OpenAI, OpenRouter, Groq, DeepSeek,
  Ollama (local) and custom OpenAI-compatible endpoints, with a provider/model
  picker in the UI. The v0.1 `AI_*` variables keep working.
- Web search connectors (Tavily, Brave) for the Research Agent with inline
  citations and a source list; honest no-search fallback without a key.
- GitHub read-only connector (repository, open issues, pull requests).
- Telegram and webhook send connectors, only after explicit confirmation.
- RSS/Atom reader with SSRF protections.
- Image generation via OpenAI/custom provider (`IMAGE_MODEL`), confirmation
  required because it may cost money.
- Connectors dashboard showing configured status and setup hints.
- `GET /api/connectors`; `/api/health` now reports version and provider.

## 0.1.0

- Initial open-source release: four agents, phone-first dashboard,
  localStorage history, single OpenAI-compatible provider (Poe by default).
