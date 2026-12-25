# Contributing to Nexus AI

Thanks for your interest! Nexus AI is intentionally small and
zero-dependency, so it stays easy to run on a phone-friendly setup and easy
to audit.

## Ground rules

- **Zero runtime dependencies.** Use Node.js 22+ built-ins only
  (`http`, `fs`, `path`, global `fetch`, …). If a feature truly needs a
  dependency, open an issue first to discuss it.
- **Never commit secrets or personal data.** No API keys, tokens, emails, or
  real user prompts in code, tests, screenshots, or issues. Use placeholders
  like `your-api-key-here`.
- **Keep the honesty rules.** The Research Agent must not fabricate sources
  (cite only fetched search results), and the Automation agent must mark
  external actions as `[NEEDS APPROVAL]` and never claim they were done.
  Sends/generation must always require explicit user confirmation.
- **Connector safety.** Keys and upstream URLs come from the server
  environment only — never from the browser. New connectors need input
  validation, timeouts, size caps, and mock-based tests (no real keys, no
  paid calls in tests).
- **Arabic/RTL support matters.** UI text changes should keep Arabic subtitles
  and `dir="auto"` handling working.

## How to contribute

1. Fork the repository and create a branch: `git checkout -b my-change`.
2. Make your change. Keep it focused — one feature or fix per pull request.
3. Test locally:
   ```bash
   npm run check          # syntax-checks server.js and public/app.js
   POE_API_KEY=your-key npm start   # or any provider from .env.example
   ```
   Then open <http://localhost:3000> and try the affected agent.
   Please do not spend other people's API points in tests.
4. Describe what changed and how you tested it in the pull request.

## Ideas welcome

- Streaming responses
- More AI/search providers behind the same connector pattern
- OAuth connectors (Gmail, Calendar) done safely with user-owned apps
- More interface languages
- Accessibility and keyboard-navigation improvements
- Deployment guides for specific hosts

By contributing, you agree that your contributions are licensed under the
project's [MIT licence](LICENSE).
