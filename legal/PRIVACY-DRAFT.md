# Privacy — DRAFT

DRAFT — not legal advice. The operator must publish their legal identity and support contact before selling subscriptions.

Effective date: 26 December 2026.

What we collect: account email, a hashed password (never the password itself), usage counts, and content you choose to save with your account (such as memory notes, workflows and schedules). Anonymous usage is counted by a random cookie plus a hashed IP address.

AI requests: prompts you submit are sent to the AI provider you select (or your own key in BYOK mode) to generate answers. Do not submit secrets or sensitive personal data. BYOK API keys are used for the request only and are never stored, logged, or returned. Server-side provider keys never reach your browser.

Agent memory: if you are logged in and save memory notes, they are stored with your account on the server and relevant notes are sent to your selected AI provider as context for your tasks; you can delete them or turn memory off in the drawer. If you are anonymous, memory notes stay in your browser (localStorage), are sent only with the task you run, and are never stored on our server. Do not save secrets in memory notes.

History: task history is stored in your browser, not on the server. Account and usage data are stored on the server.

Cookies: essential cookies only, for login sessions, CSRF protection, and anonymous usage counting. No advertising cookies.

Retention: account data and content you save are kept while your account is active. Deleting your account in the app removes it and its sessions from the live store immediately; a deletion request sent to the contact below will be completed within 30 days, including backup copies being overwritten or removed within that period. Account usage counters keep only the current day and month counts and reset as each period rolls over. Anonymous usage counters use a hashed identifier (random cookie combined with a hashed IP address), keep only the current day's count, and earlier days are pruned. Rate-limit records are keyed by hashed IP address and expire at the end of their short window (minutes to hours). Session records store a hashed token and expire after at most 30 days, or 7 days of inactivity, and are then pruned. The app keeps no request/access log and does not log prompts, keys or request bodies; limited error logs (method, path without query string, error code) may be kept by the operator's host under that host's retention. Data stored in your browser (history, anonymous memory) stays until you clear it.

Sub-processors and providers: this deployment runs on hosting chosen by the operator. Data is sent, only as needed to provide the feature you use, to the AI, search and email providers the operator configures (or that you select or supply your own key for), and to services you connect yourself, such as Google for Gmail/Calendar. Each provider processes data under its own terms and privacy policy.

International transfers: your data may be processed in the countries where the operator and those providers operate, where data-protection laws may differ from yours. The operator is responsible for any transfer safeguards required by applicable law.

Security and breaches: if a personal-data breach occurs, the operator will notify affected users without undue delay where required by law, and notify the relevant authority where required.

Your rights: you may request access, correction, export, or deletion of your account data by contacting {{SUPPORT_CONTACT}} through a private channel (for example email). Never post personal data in public GitHub Issues; if the only contact shown here is a public issue tracker, open an issue asking for a private contact channel without including personal data. You can also export or delete your account yourself in the app. We will respond within 30 days and may need to verify your identity first.

Data controller: {{OPERATOR_NAME}}. Contact: {{SUPPORT_CONTACT}}.
