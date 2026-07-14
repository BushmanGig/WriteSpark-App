# AlphaCall CRM — Implementation Progress

Status values: `done-verified` (works through the interface/tests here) ·
`implemented-unverified` (code complete; requires credentials/network unavailable
in the build sandbox — post-deploy smoke test steps included) · `in-progress` ·
`not-started` · `blocked`.

> Sandbox constraints (see audit §8): no provider API egress; git push confirmed
> only to WriteSpark-App branch `claude/production-p0`.

| # | Feature | Status | Files | Migration | Tests added | Tests pass | Remaining issue | Commit |
|---|---|---|---|---|---|---|---|---|
| 1 | Production gap audit | done-verified | docs/production-gap-audit.md | – | – | – | – | (this commit) |
| 2 | DB migrations (P0 tables, RLS, rollback) | – | – | – | – | – | – | – |
| 3 | .env.example | – | – | – | – | – | – | – |
| 4 | Auth + workspaces scaffold | – | – | – | – | – | – | – |
| 5 | RLS isolation tests (pgTAP) | – | – | – | – | – | – | – |
| 6 | Demo/live mode + status indicator | – | – | – | – | – | – | – |
| 7 | Provider capability registry | – | – | – | – | – | – | – |
| 8 | DexScreener adapter (live) | – | – | – | – | – | – | – |
| 9 | GeckoTerminal adapter (fallback) | – | – | – | – | – | – | – |
| 10 | Dedup / idempotency engine | – | – | – | – | – | – | – |
| 11 | Immutable at-call snapshots | – | – | – | – | – | – | – |
| 12 | Scoring methodology versioning | – | – | – | – | – | – | – |
| 13 | Realistic-return configurable model | – | – | – | – | – | – | – |
| 14 | Risk-check engine (unknown ≠ safe) | – | – | – | – | – | – | – |
| 15 | Worker + queue skeleton + Dockerfile | – | – | – | – | – | – | – |
| 16 | /settings/system-health | – | – | – | – | – | – | – |
| 17 | Legal & trust pages (7) | – | – | – | – | – | – | – |
| 18 | Security headers/CSP | – | – | – | – | – | – | – |
| 19 | Deployment documentation | – | – | – | – | – | – | – |

## Unfinished items intentionally NOT hidden
(Each shows an explicit "requires configuration" state in the UI, never a fake success.)

- CRM mutations, watchlists, alert delivery, signal inbox, paper trading,
  backtesting, onboarding, billing, public API: scheduled after the P0
  foundation rows above; tracked in this file as they land.
