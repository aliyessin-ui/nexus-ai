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

- `AI_API_KEY` is read from the environment and used only on the server.
  It is never sent to the browser and never logged. Keep it that way:
  never commit a real key, and rotate it immediately if it leaks.
- Prompts are not logged by the server. History is stored only in each
  visitor's browser (`localStorage`).
- There is **no built-in authentication or rate limiting**. Anyone who can
  reach a public deployment can run agents and spend the operator's API
  points/credits. Keep deployments private, or put authentication and rate
  limits in front of the app before exposing it publicly.
- Serve it over HTTPS when it is reachable beyond your own machine.
- Request bodies are size-limited and prompts are length-limited, and
  upstream calls time out, but this is not a substitute for a proper
  reverse-proxy/WAF setup on a public deployment.
