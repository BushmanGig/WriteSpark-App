# AlphaCall CRM — Production deployment guide

## Components

| Component | Host | Source |
|---|---|---|
| Web app (Next.js) | Vercel | repo root |
| Database + Auth | Supabase | supabase/migrations |
| Ingestion worker | Railway / Render / Fly.io | worker/ (Dockerfile) |
| Queue | Redis (Upstash / Railway plugin) | – |

## 1. Supabase

1. Create a project → note `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`.
2. `npx supabase link --project-ref <ref>` then `npx supabase db push` — applies `supabase/migrations/20260712000001_initial_schema.sql`.
3. Run isolation tests: `npx supabase test db` (pgTAP suite in `supabase/tests/`).
4. Rollback if ever needed: `psql $DATABASE_URL -f supabase/migrations/rollback/20260712000001_down.sql` (destructive — dump first).
5. Auth settings → enable email+password, set site URL to your Vercel domain (for reset links).

## 2. Vercel (web)

1. Project → Settings → Environment Variables: copy from `.env.example` —
   minimum for live mode: `APP_MODE=live`, the three Supabase vars.
   **Never** put service-role or provider keys in `NEXT_PUBLIC_*`.
2. `APP_MODE` is read at build time for static pages — redeploy after changing it.
3. Keep a second Vercel project (or preview env) with `APP_MODE=demo` as the staging/demo environment.

## 3. Worker

See `worker/README.md`. Minimum env: `REDIS_URL`, `DATABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`; add provider keys as they're provisioned.
Set `WORKER_HEALTH_URL=https://<worker-host>` in Vercel so
Settings → System health can read queue metrics.

## 4. Provider keys (owner to provision)

| Provider | Env var | Where |
|---|---|---|
| X API | `X_API_BEARER_TOKEN` | developer.x.com (Basic $200/mo minimum for search) |
| Birdeye | `BIRDEYE_API_KEY` | birdeye.so |
| Helius | `HELIUS_API_KEY` | helius.dev |
| Alchemy | `ALCHEMY_API_KEY` | alchemy.com |
| GoPlus | `GOPLUS_APP_KEY/SECRET` | gopluslabs.io |
| Telegram | `TELEGRAM_BOT_TOKEN` | @BotFather |
| Discord | `DISCORD_ALERT_WEBHOOK_URL` | server settings → integrations |
| Resend | `RESEND_API_KEY` | resend.com |
| Sentry | `SENTRY_DSN` | sentry.io |

DexScreener and GeckoTerminal need no keys and work immediately in live mode.

## 5. Post-deploy smoke checklist

1. `/status` shows LIVE (or DEGRADED naming the missing providers — expected until keys are added).
2. `/settings/system-health` lists dexscreener/geckoterminal as configured; worker healthy if `WORKER_HEALTH_URL` set.
3. Sign up → confirm email → sign in → protected routes redirect correctly when signed out.
4. `supabase test db` passes (workspace isolation).
5. Response headers include CSP, HSTS, X-Frame-Options DENY.
6. No seeded names (e.g. "solwhisperer", "CAPY") appear anywhere in live mode.

## 6. Backups & recovery

Supabase: enable PITR (Pro) or nightly `supabase db dump` to storage.
Worker/queue hold no unique state (jobs re-derive from providers + DB).
