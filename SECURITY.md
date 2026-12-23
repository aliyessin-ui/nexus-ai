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

## Security notes for operators

- All connector keys/tokens (`POE_API_KEY`, `OPENAI_API_KEY`,
  `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `AI_API_KEY`,
  `TAVILY_API_KEY`, `BRAVE_SEARCH_API_KEY`, `GITHUB_TOKEN`,
  `TELEGRAM_BOT_TOKEN`, `WEBHOOK_SECRET`, …) are read from the server
  environment and used only on the server. They are never sent to the
  browser (`/api/connectors` returns configured status and variable names
  only) and never logged. Never commit a real key; rotate it immediately
  if it leaks.
- Prompts are not logged by the server. History is stored only in each
  visitor's browser (`localStorage`).
- The browser cannot supply upstream base URLs. AI, search, GitHub,
  Telegram and webhook endpoints come from the server environment only,
  which prevents SSRF through those connectors. Model ids, provider ids,
  GitHub owner/repo names and payload sizes are validated.
- The RSS reader is the one connector that fetches a user-supplied URL, so
  it is SSRF-guarded: http/https only, no embedded credentials, standard
  ports only (80/443), localhost/private/link-local/reserved addresses
  blocked after DNS resolution, redirects re-checked (max 3), 10s timeout,
  1 MB size cap. Residual risk: DNS rebinding (TOCTOU) between the check
  and the fetch cannot be fully eliminated in a zero-dependency app. Do not
  set `RSS_ALLOW_PRIVATE=true` outside local development.
- Telegram sends, webhook sends and image generation require an explicit
  confirmation in the UI plus `confirm: true` in the API call. Nothing is
  sent or generated automatically.
- There is **no built-in authentication or rate limiting**. Anyone who can
  reach a public deployment can run agents and spend the operator's
  AI/search/image credits, and can trigger Telegram/webhook sends. Keep
  deployments private, or put authentication and rate limits in front of
  the app before exposing it publicly.
- Serve it over HTTPS when it is reachable beyond your own machine.
- Request bodies are size-limited, prompts are length-limited, and upstream
  calls time out with response-size caps, but this is not a substitute for
  a proper reverse-proxy/WAF setup on a public deployment.

## Accounts & storage

- Passwords are hashed with scrypt; session tokens are hashed at rest and sent
  only in HttpOnly cookies. Enable `COOKIE_SECURE=true` behind HTTPS.
- BYOK keys are request-only and must never be logged or persisted.
- Operator-funded anonymous use is off unless `DEMO_OPERATOR_FUNDED=true`;
  monitor provider spend/abuse if you enable it.
- Protect `DATA_FILE` with a persistent volume, restrictive permissions, and
  backups. JSON storage is single-instance only.
- Rotate `SESSION_SECRET` if exposed.
