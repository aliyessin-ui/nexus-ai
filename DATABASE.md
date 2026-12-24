# Database / persistence

Nexus AI persists accounts, sessions, usage, memory, workflows, schedules,
schedule inbox, Telegram bot config (encrypted), and billing identifiers
through one seam: `lib/store.js`.

## Current adapter: JSON file

`createJsonStore({ dataFile, fallbackFile, extraArrayFields })` returns:

- `load()` — the mutable store object (cached in memory)
- `save()` — atomic rewrite (tmp file + fsync + rename), `.bak` rotation,
  corrupt-file quarantine, fallback file if the primary path fails
- `status()` — `{ writable, fallback, adapter: "json" }` (shown in `/api/health`)

Limits, honestly: **single instance only**. Two running copies would each
cache the store and overwrite each other. Writes rewrite the whole file,
so this suits small deployments (the current Railway single instance).

## Moving to a real database

Implement the same three functions over SQLite or Postgres and swap the
`createJsonStore(...)` call in `server.js`; handlers do not change.

Suggested schema when user count grows:

- `users(id, email unique, password_hash, plan, subscription_status,
  current_period_end, entitlement_source, polar_customer_id,
  polar_subscription_id, usage jsonb, memory jsonb, mfa jsonb, created_at)`
- `sessions(token_hash primary key, user_id, created_at, expires_at)`
- `workflows(id, user_id, data jsonb)`, `schedules(id, user_id, data jsonb)`,
  `schedule_inbox(id, user_id, data jsonb)`
- `demo_usage(day, demo_id, count, primary key(day, demo_id))`
- `webhook_events(id primary key, received_at)` (hosted edition)

Migration: read the JSON store once, insert rows, keep the JSON file as
backup, flip the adapter, verify `/api/health` shows the new adapter.
