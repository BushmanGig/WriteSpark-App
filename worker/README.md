# AlphaCall ingestion worker

Always-on service owning ingestion, scoring updates and alert delivery.
Vercel serverless cannot hold streams or long backfills — this runs on
Railway, Render, Fly.io or any Docker host.

## Local development

```bash
cd worker
npm install
# needs a Redis: docker run -p 6379:6379 redis:7-alpine
REDIS_URL=redis://localhost:6379 npm run dev
curl localhost:8787/health
```

## Production deployment (Railway example)

1. Create a Redis instance (Railway plugin or Upstash) → `REDIS_URL`.
2. New service → Deploy from repo → root directory `worker/` (Dockerfile detected).
3. Set env: `REDIS_URL`, `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, provider
   keys from `.env.example`, `WORKER_HEALTH_PORT=8787`.
4. Expose port 8787; point uptime monitoring at `/health`.
5. `/health` returns 200 when Redis is connected; 503 otherwise. Payload
   includes queue depth, oldest queued job age, processed/failed/dead-letter
   counts and last-event time — the web app's System Health page reads it via
   `WORKER_HEALTH_URL`.

## Semantics

- 15 stage queues (see `STAGES` in src/index.ts), each with exponential-backoff
  retries up to `JOB_MAX_ATTEMPTS` (default 5).
- Permanent failures land in the `dead_letter` queue with stage, payload,
  error and attempt count; replay = re-add to the source queue (admin control
  on the System Health page once the web↔worker API lands).
- Consumers are idempotent: persistence goes through the dedup engine
  (`src/lib/ingest/dedupe.ts`) and the DB unique constraints, so replays and
  duplicate webhooks cannot create duplicate posts, calls or alerts.
- Graceful shutdown on SIGTERM/SIGINT: drains in-flight jobs, closes queues.

## Status honesty

Stage processors currently **fail loudly** ("not yet wired") rather than
pretending to work — wiring lands per-provider as credentials are configured.
See docs/implementation-progress.md.
