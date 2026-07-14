# AlphaCall CRM — Implementation Progress

Status values: `done-verified` (works through the interface/tests in this
environment) · `implemented-unverified` (code complete; verification requires
credentials/network unavailable in the build sandbox — post-deploy steps
listed) · `in-progress` · `not-started` · `blocked`.

> Sandbox constraints (audit §8): no provider API egress (DexScreener,
> Supabase, Telegram, Discord etc. all blocked); git push confirmed only to
> WriteSpark-App branch `claude/production-p0`.

## P0 status

| # | Feature | Status | Files | Migration | Tests | Pass | Remaining issue |
|---|---|---|---|---|---|---|---|
| 1 | Production gap audit | done-verified | docs/production-gap-audit.md | – | – | – | – |
| 2 | DB schema (47 tables, RLS, immutability triggers, rollback) | implemented-unverified | supabase/migrations/*, rollback/* | 20260712000001 | pgTAP suite written | not run here | Needs a Supabase project: `supabase db push`, then `supabase test db` |
| 3 | .env.example (all providers, no secrets) | done-verified | .env.example | – | – | – | – |
| 4 | Auth (sign in/up/out, reset, protected routes, validation) | implemented-unverified | middleware.ts, src/lib/supabase/*, src/app/login/* | uses 0001 | – | – | Needs SUPABASE env; then verify sign-up→sign-in→redirect flow. Workspace CRUD UI not started (schema+RLS ready) |
| 5 | RLS isolation tests | implemented-unverified | supabase/tests/rls_isolation.test.sql | – | 12 assertions | not run here | Run `supabase test db` post-provisioning |
| 6 | Demo/live separation + status indicator | done-verified | src/lib/mode.ts, src/lib/data/index.ts, src/components/ModeStatus.tsx | – | 8 | ✅ | Verified: live build drops seeded pages (39→22 routes), shows OFFLINE, feed empty, /token/t-capy → 404 |
| 7 | Provider capability registry (health, circuit breaker, priority) | done-verified | src/lib/providers/{capabilities,registry,live}.ts | – | 3 | ✅ | – |
| 8 | DexScreener adapter | implemented-unverified | src/lib/providers/adapters/dexscreener.ts | – | 4 fixture tests | ✅ | Live smoke test post-deploy: `curl api.dexscreener.com` blocked from sandbox |
| 9 | GeckoTerminal fallback adapter | implemented-unverified | src/lib/providers/adapters/geckoterminal.ts | – | 1 fixture test | ✅ | Same |
| 10 | Dedup/idempotency engine | done-verified | src/lib/ingest/dedupe.ts | unique keys in 0001 | 9 | ✅ | DB-level duplicate test needs live DB |
| 11 | Immutable at-call snapshots | done-verified | src/lib/ingest/snapshot.ts | mutation-blocked tables in 0001 | 2 | ✅ | – |
| 12 | Scoring methodology versioning | done-verified | src/lib/scoring/callerAlpha.ts, profile UI | score_methodologies in 0001 | 1 | ✅ | – |
| 13 | Realistic-return configurable model | done-verified | src/lib/scoring/realisticReturn.ts | – | 6 | ✅ | Admin UI for assumptions not started (env-configurable now) |
| 14 | Risk-check engine (unknown ≠ safe) | done-verified | src/lib/risk/checks.ts | risk_snapshots in 0001 | 3 | ✅ | GoPlus adapter to feed it not started |
| 15 | Worker + queue + DLQ + Dockerfile + health | implemented-unverified | worker/* | ingestion_jobs/failed_jobs in 0001 | typecheck ✅ | – | Needs Redis + host; stage processors intentionally fail-loud until providers wired |
| 16 | /settings/system-health | done-verified | src/app/settings/system-health/page.tsx | – | – | route 200 ✅ | Admin actions disabled (no fake success) until worker admin API |
| 17 | Legal & trust pages (7) | done-verified | src/app/{methodology,risk-disclosure,privacy,terms,data-sources,status,contact}/ | – | routes 200 ✅ | – |
| 18 | Security headers/CSP + server-side validation on auth actions | done-verified | next.config.ts, login/actions.ts | – | headers verified via curl ✅ | – | CSP still allows 'unsafe-inline' scripts (Next runtime); nonce migration later |
| 19 | Deployment documentation | done-verified | docs/07-deployment.md, worker/README.md | – | – | – | – |

## Not started (next in queue, in order)
CRM mutations (server actions + optimistic UI) → watchlists → alert rule
engine + Telegram/Discord/email delivery + delivery log → duplicate review
screen → onboarding → Signal Inbox (P1) → paper trading (P1) → backtesting
(P1). Each lands with tests and appears here when it does.

## P0 acceptance criteria coverage (22 items)
Met in this environment: 6 (demo/live), 7 (snapshots), 8–9 (versioned,
explained scores), 10 (risk statuses), 17 (no silent demo fallback — verified),
19 (responsive), 20 (no keys in browser; server-only modules + CSP), 21 (legal
pages), 22 (deploy docs). Ready pending owner-provisioned services: 1–5
(account/workspace/isolation — needs Supabase), 4–5 (real ingestion — needs X
key + worker host), 11–13 (CRM persistence), 14–15 (alert delivery), 16
(provider failures on health screen — page live, real failures need traffic),
18 (E2E tests — after auth is verifiable).

## Commits on branch claude/production-p0
- 94d8d17 docs: production gap audit and implementation progress tracker
- 69fa86d db: initial production schema migration with RLS, rollback, pgTAP
- b6cf4c2 providers: capability registry + DexScreener/GeckoTerminal adapters
- e602733 mode: strict demo/live separation with status indicator
- 8991830 ingest: dedup/idempotency engine and immutable at-call snapshots
- a5b8e76 scoring: methodology versioning, realistic-return model, risk checks
- (next) auth scaffold, worker, system health, legal pages, deploy docs
