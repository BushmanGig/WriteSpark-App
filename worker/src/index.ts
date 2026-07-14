// AlphaCall ingestion worker — always-on service (Railway / Render / Fly).
// Continuous ingestion must not depend on short-lived serverless requests:
// this process owns streams, polling, scoring updates and alert delivery.
//
// Pipeline stages (P0 §6). Each stage is a named BullMQ queue with retries,
// exponential backoff and a dead-letter queue. Consumers are idempotent —
// replaying any job is safe because persistence uses the dedup keys and
// unique constraints from migration 0001.

import { createServer } from "node:http";
import { Queue, QueueEvents, Worker, type Job } from "bullmq";
import IORedis from "ioredis";

const REDIS_URL = process.env.REDIS_URL;
const HEALTH_PORT = Number(process.env.WORKER_HEALTH_PORT ?? 8787);
const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY ?? 4);
const MAX_ATTEMPTS = Number(process.env.JOB_MAX_ATTEMPTS ?? 5);

export const STAGES = [
  "social.stream_event",   // 1. receive social stream events
  "social.poll_caller",    // 2. poll tracked callers when streaming unavailable
  "social.backfill",       // 3. backfill recent posts when a caller is added
  "extract.contracts",     // 4. extract token contracts
  "resolve.chain",         // 5. resolve token chain
  "resolve.author",        // 6. normalise author identities
  "persist.post",          // 7. save immutable source posts (dedup-guarded)
  "classify.call",         // 8. detect measurable calls
  "snapshot.market",       // 9. capture market conditions at call time
  "update.caller_stats",   // 10. update caller statistics
  "update.token_scores",   // 11. update token scores
  "detect.convergence",    // 12. detect convergence
  "update.narratives",     // 13. update narratives
  "alerts.evaluate",       // 14. evaluate alert rules
  "alerts.deliver",        // 15/16. queue + retry alert deliveries
] as const;
export type Stage = (typeof STAGES)[number];

const DLQ = "dead_letter"; // 17. permanent failures land here for replay

interface HealthState {
  startedAt: string;
  redis: "connected" | "disconnected" | "not_configured";
  processed: number;
  failed: number;
  deadLettered: number;
  lastEventAt: string | null;
  shuttingDown: boolean;
}
const health: HealthState = {
  startedAt: new Date().toISOString(),
  redis: REDIS_URL ? "disconnected" : "not_configured",
  processed: 0,
  failed: 0,
  deadLettered: 0,
  lastEventAt: null,
  shuttingDown: false,
};

// ---- stage processors -------------------------------------------------------
// Each processor is deliberately thin: it validates the payload, calls the
// shared domain logic (dedupe, snapshot capture, scoring — the same modules
// the web app unit-tests), persists via the service-role database client, and
// enqueues the next stage. Domain logic stays in src/lib; this file is wiring.
async function processStage(stage: Stage, job: Job): Promise<void> {
  switch (stage) {
    // Wiring lands stage-by-stage as provider credentials are configured.
    // Every unimplemented stage fails loudly — no silent success.
    default:
      throw new Error(
        `stage ${stage} is not yet wired to providers/database (job ${job.id}). ` +
          `This is intentional: unimplemented stages fail rather than fake success.`,
      );
  }
}

async function main(): Promise<void> {
  if (!REDIS_URL) {
    console.error(
      JSON.stringify({ level: "error", msg: "REDIS_URL not set — worker cannot start queues. Health endpoint only." }),
    );
    startHealthServer(null, []);
    return;
  }

  const connection = new IORedis(REDIS_URL, { maxRetriesPerRequest: null });
  connection.on("ready", () => (health.redis = "connected"));
  connection.on("end", () => (health.redis = "disconnected"));

  const dlq = new Queue(DLQ, { connection });
  const workers: Worker[] = [];

  for (const stage of STAGES) {
    const worker = new Worker(
      stage,
      async (job) => {
        await processStage(stage, job);
        health.processed += 1;
        health.lastEventAt = new Date().toISOString();
      },
      {
        connection,
        concurrency: CONCURRENCY,
        // exponential backoff between attempts; after MAX_ATTEMPTS → DLQ
      },
    );
    worker.on("failed", async (job, err) => {
      health.failed += 1;
      if (job && job.attemptsMade >= (job.opts.attempts ?? MAX_ATTEMPTS)) {
        health.deadLettered += 1;
        await dlq.add("dead", {
          stage,
          payload: job.data,
          error: String(err?.message ?? err),
          attempts: job.attemptsMade,
          diedAt: new Date().toISOString(),
        });
      }
    });
    workers.push(worker);
  }

  const queues = STAGES.map((s) => new Queue(s, { connection }));
  new QueueEvents(DLQ, { connection }); // subscribable for the replay UI

  startHealthServer(connection, queues);

  // graceful shutdown: stop taking jobs, finish in-flight, close connections
  const shutdown = async (signal: string) => {
    health.shuttingDown = true;
    console.error(JSON.stringify({ level: "info", msg: `received ${signal}, draining` }));
    await Promise.allSettled(workers.map((w) => w.close()));
    await Promise.allSettled(queues.map((q) => q.close()));
    await connection.quit();
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

function startHealthServer(connection: IORedis | null, queues: Queue[]): void {
  createServer(async (req, res) => {
    if (req.url === "/health") {
      let queueDepth: number | null = null;
      let oldestQueuedMs: number | null = null;
      if (connection && queues.length) {
        try {
          const counts = await Promise.all(queues.map((q) => q.getWaitingCount()));
          queueDepth = counts.reduce((a, b) => a + b, 0);
          const oldest = await queues[0].getJobs(["waiting"], 0, 0);
          oldestQueuedMs = oldest[0] ? Date.now() - oldest[0].timestamp : null;
        } catch {
          /* redis down — reported via health.redis */
        }
      }
      res.writeHead(health.redis === "connected" ? 200 : 503, { "content-type": "application/json" });
      res.end(JSON.stringify({ ...health, queueDepth, oldestQueuedMs }));
      return;
    }
    res.writeHead(404);
    res.end();
  }).listen(HEALTH_PORT, () => {
    console.error(JSON.stringify({ level: "info", msg: `health endpoint on :${HEALTH_PORT}/health` }));
  });
}

void main();
