# Database / persistence

Sahbi AI persists accounts, sessions, usage, memory, workflows, schedules,
through one seam: `lib/store.js` (JSON) / `lib/sqlite-store.js` (SQLite,
`STORE_ADAPTER=sqlite`).

## Encryption at rest

When `SESSION_SECRET` is set (required, at least 32 characters, in
production — the server refuses to start without it rather than write
user data in plaintext), the whole store payload is one AES-256-GCM
envelope: `sahbi-store:v1:<kid>:<iv>:<tag>:<ct>` (base64url, random IV
per save, kid bound into the AAD; see `lib/store-crypto.js`). The key
is HKDF-SHA256-derived from `SESSION_SECRET` with info
`sahbi-store-v1`, separate from the per-secret keys. This applies to
the JSON primary/fallback/`.bak` files and to the SQLite whole-state
row alike. Legacy plaintext stores migrate on first load (re-saved
encrypted, plaintext copies scrubbed, SQLite WAL checkpointed +
vacuumed). `SESSION_SECRET_OLD` decrypts only, for rotation: the store
re-encrypts under the new secret on the first boot with it set.
Tampering or a wrong/missing secret fails closed — startup aborts and
the store is left untouched, never quarantined-and-emptied. Development
without `SESSION_SECRET` runs in plaintext with a loud warning. The
per-user account export remains readable JSON by design.

## Rate limits across instances

Fixed-window rate-limit buckets (`lib/rate-limit.js`) are shared when
the SQLite adapter is active: each hit is one bounded upsert in a
`rate_limits` table (same pattern as `mcp_approvals`), so instances
sharing the database count together and limits do not multiply per
instance. Expired buckets are deleted on write; the table is capped
at 20,000 buckets. With the JSON adapter (single instance) buckets
stay in memory, exactly as before. If the shared table is
unavailable, a hit falls back to the in-memory bucket rather than
dropping the limit. Note the whole-state store itself is still
single-writer; shared rate limits do not make multi-instance store
writes safe.

## Current adapter: JSON file

`createJsonStore({ dataFile, fallbackFile, extraArrayFields, keyring })` returns:

- `load()` — the mutable store object (cached in memory)
- `save()` — atomic rewrite (tmp file + fsync + rename), `.bak` rotation,
  corrupt-file quarantine, fallback file if the primary path fails
- `status()` — `{ writable, fallback, adapter: "json", encrypted }` (shown in `/api/health`)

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
Note the JSON/SQLite payloads are encrypted envelopes when
`SESSION_SECRET` is set: decrypt with `lib/store-crypto.js`
(`decryptStorePayload(makeStoreKeyring(secret, oldSecret), raw)`)
before importing, and never write a plaintext copy to disk.
