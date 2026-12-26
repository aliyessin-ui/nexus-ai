# Sahbi AI — Railway setup (phone-friendly)

> Never send passwords, tokens, or secret values in chat — screenshots must
> hide secret values.

## What you get

- Railway Free: $0, no card, a small monthly usage credit, and a 0.5 GB
  Volume for account data.
- The service sleeps after inactivity and wakes on the first request, so the
  first visit can be slow. If the monthly usage credit runs out, the service
  stops until the next cycle.
- Start with **BYOK only** (`DEMO_OPERATOR_FUNDED=false`): visitors use
  their own AI key, so your provider credits are not spent.

## Source route

Deploy this open-source repository (`aliyessin-ui/sahbi-ai`) or your fork:
connect Railway to the GitHub repo and every push redeploys automatically.
Do not put secrets in the repo. Alternatively, `railway up` from a computer
deploys this folder without GitHub.

## Steps

1. Open [railway.com](https://railway.com) and **sign in with GitHub**.
2. **New Project** → **Deploy from GitHub repo** → select the private
   `sahbi-ai` repo (authorize Railway for that repo only if asked).
   Railway finds `railway.json` + `Dockerfile` and builds automatically.
3. Open the service → **Variables** and add (names and safe values only):
   - `NODE_ENV=production`
   - `DATA_FILE=/data/sahbi-hosted.json`
   - `COOKIE_SECURE=true`
   - `TRUST_PROXY=true`
   - `SESSION_SECRET=` a long random value you generate yourself
     (for example 40+ random characters; never reuse a password, never
     share it in chat)
   - `DEMO_OPERATOR_FUNDED=false`
   - Do **not** set `PORT` — Railway injects it; the server binds
     `0.0.0.0:$PORT`.
4. Add storage so accounts survive restarts:
   service → **Volumes** (or right-click the service → **Attach Volume**)
   → mount path **`/data`** → create. This must match `DATA_FILE` above.
   Without the Volume, accounts and usage are lost on redeploy.
5. **Settings → Networking → Generate Domain** to get your public
   `https://…up.railway.app` address.
6. Deploy / redeploy, then verify from your phone:
   - Open `https://<your-domain>/api/health` — expect `"ok":true`.
   - Open `https://<your-domain>/` — the site should load.
   - Try the Demo with your own provider key (BYOK) and confirm an answer
     arrives.
   - Register a test account, log out, log back in.
7. Send back only: the public domain, a screenshot of the health result,
   and any error message text. **Never** send variable values, tokens, or
   your Railway/GitHub password.

## If stuck

- Build fails: screenshot the last build-log lines (hide any secrets).
- Healthcheck fails / 502: check the deploy log for the listening line and
  confirm no `PORT` variable was set manually.
- Accounts disappear: the Volume is missing or `DATA_FILE` does not start
  with `/data/`.
- Login works then logs out: confirm `COOKIE_SECURE=true` and that you use
  the `https://` domain.

## Limits to remember

- Free usage credit is small; sleep/wake delays are normal.
- One instance only: the JSON data file on the Volume is not shared between
  replicas. Keep replicas at 1.
- Back up `/data/sahbi-hosted.json` before big changes; there is no
  automatic backup on the free plan.
- Upgrade to Railway Hobby ($5/month) only when real users arrive or the
  sleep/usage limits become a real problem.

## CAPTCHA (Turnstile) + Resend custom domain

- **Turnstile:** dash.cloudflare.com → Turnstile → Add widget, hostname
  your Railway domain (e.g. `your-service.up.railway.app`), mode Managed. Put the Site
  Key / Secret Key in Railway Variables as `TURNSTILE_SITE_KEY` /
  `TURNSTILE_SECRET_KEY` (never in chat or git). After redeploy,
  `/api/health` must show `captchaConfigured: true`.
- **Resend domain:** `onboarding@resend.dev` only delivers to the Resend
  account owner's email. For real users: Resend → Domains → Add domain
  (a domain you own) → add the DKIM/SPF DNS records → Verify → set
  Railway `EMAIL_FROM=Sahbi AI <noreply@your-domain>` → redeploy → test
  registration with a different email. Without your own domain this step
  stays unfinished; see README "Email (Resend)".
