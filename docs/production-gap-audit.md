# AlphaCall CRM — Production Gap Audit

**Date:** 2026-07-12 · **Auditor:** engineering (P0 kickoff) · **Baseline commit:** `b4dd5c8`
**Live URL:** https://alpha-call-crm.vercel.app/ (Vercel, auto-deploy from `main`)

## 1. Current architecture (as found)

| Layer | Finding |
|---|---|
| Framework | Next.js 15 (App Router), React 19, TypeScript 5.7 strict, Tailwind CSS v4 |
| Rendering | Mostly SSG/SSR server components; 3 dynamic routes using `searchParams` (feed, emerging, leaderboards) |
| Database | **None.** All data from `src/lib/data/seed.ts` — a deterministic in-memory dataset computed at module load |
| Authentication | **None.** Every route public |
| API routes | **None.** All data access is direct module import in server components |
| Provider layer | Typed interfaces (`MarketDataProvider`, `SocialProvider`) in `src/lib/providers/types.ts` with mock implementations only; static `providerHealth` list |
| Scoring | Pure, unit-tested engines: Caller Alpha (10 weighted components + capped penalties, Bayesian shrinkage, Wilson CIs), Runner Probability (5 groups + risk deductions + explanations), convergence classifier (independence-weighted) — sound and reusable |
| Background jobs | None |
| Queue | None |
| Env vars | None consumed anywhere; no `.env.example` |
| Tests | 22 vitest unit tests (scoring bounds/monotonicity, AI schema validation). No integration/E2E |
| Security | No auth, no CSP/headers config, no rate limiting, no input validation surface (no mutations exist) |
| Deployment | Vercel zero-config; no worker; no staging; no migrations |
| SQL schema | `db/schema.sql` — a **design document**, never executed anywhere; good basis for real migrations |

## 2. Feature status inventory

### Working (real logic, demo data)
- All 12 navigation sections render with coherent, cross-linked data
- Scoring engines with full component decomposition in UI
- Convergence classification with evidence
- ⌘K command bar (search + NL→filter examples)
- Dark/light theming, responsive layout, honest "MOCK DATA" banner

### Partially working
- **Live Feed filters** — real, but URL-param based only; no saved views
- **Leaderboards** — computed from seeded calls; thresholds/CIs real
- **Settings → Providers** — displays static health objects, no real checks

### Mock-only / non-functional controls (violations of "no fake buttons")
- Caller profile: **Follow**, **Add to list** buttons — no-ops
- PostCard: **Add to CRM / Investigate / Create alert** — links to pages, don't create records
- Alert rules — display only; nothing fires or delivers; toggle not interactive
- CRM notes/tags/status — seeded, not editable
- Investigations — read-only case files
- Reports "exports" — correctly badged *Ships in Phase 3*, not fake, but not functional
- All engagement metrics on posts, all market data — seeded

### Features described but not implemented
Real ingestion, token resolution against live providers, alert delivery, watchlists, tasks/reminders, paper trading, backtesting, team/workspaces, auth, exports, API.

## 3. Security risks (current)

1. **No authentication** — acceptable only while data is 100% synthetic; blocker for any user data.
2. No secrets exist yet — good; the risk is *future* leakage (client components importing server config). Mitigation: server-only config module + `.env.example` discipline + `NEXT_PUBLIC_` allow-list.
3. No CSP/security headers.
4. No rate limiting or abuse controls (no mutating endpoints yet).
5. Seed module executes in any bundle importing it — must never ship inside authenticated live pages.

## 4. Data-quality risks

1. **Demo/live contamination** — highest risk. Seeded records must be structurally unreachable in live mode (separate source, mode flag, no silent fallback).
2. No idempotency/dedup anywhere (nothing ingests yet) — must exist before first real ingest.
3. "Market cap at call" must come from immutable at-call snapshots, never recomputed from current values.
4. Sandbox limitation discovered during audit: **all provider APIs are unreachable from this build environment** (egress proxy 403 for dexscreener/coingecko/birdeye/telegram/discord/supabase). Consequence: provider adapters are developed against recorded fixtures here and must be smoke-verified post-deploy. Tracked per feature in `implementation-progress.md`.

## 5. Recommended architecture (P0)

- **Database:** Supabase Postgres. Version-controlled SQL migrations in `supabase/migrations/` (the existing `db/schema.sql` is superseded by these). RLS on every workspace-scoped table.
- **Auth:** Supabase Auth (email+password with reset), `@supabase/ssr` cookie sessions, Next middleware protecting all app routes; workspace model with owner/admin/analyst/viewer roles.
- **Modes:** `APP_MODE=demo|live` env. Demo = seeded module. Live = database only; missing providers ⇒ DEGRADED; no DB ⇒ empty states + setup prompts. Status pill in the header on every screen.
- **Providers:** capability-based adapter registry (social_search, market_snapshot, token_security, notification_delivery, …) with per-provider health, latency, rate budget, circuit breaker, priority. DexScreener (keyless) first; Birdeye/GeckoTerminal/Helius/Alchemy/GoPlus behind env keys.
- **Worker:** separate always-on Node service (Railway/Render/Fly), BullMQ + Redis durable queue, 17-stage pipeline (stream/poll → extract → resolve → persist immutable post → classify call → snapshot market → update stats/scores → convergence → narratives → alert eval → delivery), DLQ + replay, health endpoint, graceful shutdown. Vercel serverless is unsuitable for continuous ingestion — web app stays on Vercel, worker runs elsewhere.
- **Alerts:** rule engine in worker; delivery adapters (in-app row, Telegram bot, Discord webhook, email via Resend, signed webhook); idempotency key `workspace + rule + event`; delivery log with retries.

## 6. Implementation order (P0)

1. This audit + progress tracker
2. Migrations (all P0 tables) + `.env.example`
3. Auth + workspaces + RLS (+ isolation tests)
4. Demo/live mode separation + status indicator
5. Provider capability architecture + DexScreener/GeckoTerminal adapters
6. Worker + queue skeleton (deployable), ingestion pipeline stages
7. Dedup/idempotency + duplicate tests
8. Immutable market snapshots at call time
9. Scoring methodology versioning + "why this score" parity
10. Risk-check engine (pass/warning/critical/**unknown**)
11. CRM mutations (follow/tags/lists/status/notes/tasks) persisted
12. Watchlists
13. Alert rules + delivery + log
14. `/settings/system-health`
15. Security hardening (headers, validation, rate limits)
16. Legal pages
17. Test expansion
18. Deployment docs

## 7. External services required (owner must provision)

| Service | Purpose | Est. monthly cost |
|---|---|---|
| Supabase (Pro recommended) | Postgres + Auth + RLS | $0–25 |
| X API (Basic→Pro) | caller posts, search/stream | $200 → $5,000 |
| DexScreener | market snapshots | $0 (public, rate-limited) |
| Birdeye | Solana market/holder data | $0–99 |
| GeckoTerminal/CoinGecko | fallback market data | $0–129 |
| Helius | Solana RPC/webhooks | $0–49 |
| Alchemy | Ethereum+Base RPC | $0–49 |
| GoPlus | token security checks | free tier |
| Redis (Upstash/Railway) | durable queue | $0–10 |
| Worker host (Railway/Render/Fly) | ingestion service | $5–20 |
| Resend (or similar) | email alerts | $0–20 |
| Telegram Bot / Discord webhook | alert delivery | $0 |
| Sentry | error monitoring | $0–26 |
| **Total (starter)** | | **≈ $205–450/mo** (dominated by X API tier) |

## 8. Constraint log

- This build session cannot reach any provider API (egress policy) ⇒ integrations are fixture-tested here, post-deploy smoke tests documented per feature.
- This session's git access is confirmed for `BushmanGig/WriteSpark-App` only; `AlphaCall-CRM` access is pending a GitHub-App grant. Work is committed to branch `claude/production-p0` here per working rule 15 (never push to an unconfirmed repo).
