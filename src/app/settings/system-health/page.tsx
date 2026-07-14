import { liveRegistry } from "@/lib/providers/live";
import { getAppMode, isSupabaseConfigured } from "@/lib/mode";
import { currentStatus } from "@/components/ModeStatus";
import { ALPHA_METHODOLOGY_VERSION } from "@/lib/scoring/callerAlpha";
import { Card, SectionTitle, StatusDot } from "@/components/ui";

export const dynamic = "force-dynamic";

async function workerHealth(): Promise<Record<string, unknown> | null> {
  const url = process.env.WORKER_HEALTH_URL;
  if (!url) return null;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/health`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return { error: "worker unreachable" };
  }
}

export default async function SystemHealthPage() {
  const mode = getAppMode();
  const { status, detail } = currentStatus();
  const providers = liveRegistry().statuses();
  const worker = await workerHealth();
  const dbConfigured = isSupabaseConfigured();

  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>System health — overall: {status.toUpperCase()}</SectionTitle>
        <div className="grid gap-3 p-4 text-[12px] sm:grid-cols-2 lg:grid-cols-4">
          <div><p className="text-[10px] uppercase text-dim">Web application</p><StatusDot live label="serving (this page rendered)" /></div>
          <div>
            <p className="text-[10px] uppercase text-dim">Database</p>
            <StatusDot live={dbConfigured} label={dbConfigured ? "configured" : "not configured"} />
          </div>
          <div>
            <p className="text-[10px] uppercase text-dim">Worker</p>
            <StatusDot
              live={Boolean(worker && !("error" in worker))}
              label={!worker ? "not configured (WORKER_HEALTH_URL unset)" : "error" in worker ? "unreachable" : "healthy"}
            />
          </div>
          <div>
            <p className="text-[10px] uppercase text-dim">Mode</p>
            <p>{mode.toUpperCase()} — <span className="text-dim">{detail}</span></p>
          </div>
        </div>
        {worker && !("error" in worker) && (
          <div className="num grid gap-3 border-t border-line p-4 text-[12px] sm:grid-cols-2 lg:grid-cols-5">
            <div><p className="text-[10px] uppercase text-dim">Queue depth</p><p>{String(worker.queueDepth ?? "—")}</p></div>
            <div><p className="text-[10px] uppercase text-dim">Oldest queued</p><p>{worker.oldestQueuedMs ? `${Math.round(Number(worker.oldestQueuedMs) / 1000)}s` : "—"}</p></div>
            <div><p className="text-[10px] uppercase text-dim">Processed</p><p>{String(worker.processed)}</p></div>
            <div><p className="text-[10px] uppercase text-dim">Failed</p><p>{String(worker.failed)}</p></div>
            <div><p className="text-[10px] uppercase text-dim">Dead-letter</p><p>{String(worker.deadLettered)}</p></div>
          </div>
        )}
        <p className="border-t border-line px-4 py-2 text-[11px] text-dim">
          Scoring methodology: <span className="num">{ALPHA_METHODOLOGY_VERSION}</span> · deployment:{" "}
          <span className="num">{process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local"}</span>
        </p>
      </Card>

      <Card>
        <SectionTitle>Providers</SectionTitle>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-line text-[10px] uppercase tracking-wide text-dim">
                <th className="px-4 py-2 font-medium">Provider</th>
                <th className="px-2 py-2 font-medium">Configured</th>
                <th className="px-2 py-2 font-medium">Circuit</th>
                <th className="num px-2 py-2 font-medium">Priority</th>
                <th className="num px-2 py-2 font-medium">p50 latency</th>
                <th className="num px-2 py-2 font-medium">Req/min window</th>
                <th className="num px-2 py-2 font-medium">Rate limit</th>
                <th className="num px-2 py-2 font-medium">Est. cost/mo</th>
                <th className="px-2 py-2 font-medium">Last success</th>
                <th className="px-4 py-2 font-medium">Last error</th>
              </tr>
            </thead>
            <tbody>
              {providers.map((p) => (
                <tr key={p.id} className="border-b border-line/60">
                  <td className="px-4 py-2 font-semibold">{p.id}
                    <span className="ml-2 text-[10px] text-dim">{p.capabilities.join(", ")}</span>
                  </td>
                  <td className="px-2 py-2">{p.configured ? "yes" : "no key"}</td>
                  <td className={`px-2 py-2 ${p.circuit === "open" ? "text-danger" : p.circuit === "half_open" ? "text-warn" : "text-dim"}`}>{p.circuit}</td>
                  <td className="num px-2 py-2">{p.priority}</td>
                  <td className="num px-2 py-2">{p.latencyMsP50 ? `${p.latencyMsP50}ms` : "—"}</td>
                  <td className="num px-2 py-2">{p.requestsInWindow}</td>
                  <td className="num px-2 py-2">{p.rateLimitPerMinute ?? "—"}</td>
                  <td className="num px-2 py-2">${p.estimatedMonthlyCostUsd}</td>
                  <td className="px-2 py-2 text-dim">{p.lastSuccessAt ? p.lastSuccessAt.slice(11, 19) : "never (no traffic yet)"}</td>
                  <td className="px-4 py-2 text-dim">{p.lastError ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-line px-4 py-2 text-[11px] text-dim">
          X API, Birdeye, Helius, Alchemy and GoPlus appear here automatically once their env keys are set
          (see .env.example). This deployment has {providers.filter((p) => p.configured).length} configured provider(s).
        </p>
      </Card>

      <Card>
        <SectionTitle>Admin actions</SectionTitle>
        <div className="flex flex-wrap gap-2 p-4">
          {["Retry failed job", "Replay dead-letter event", "Pause provider", "Change provider priority", "Trigger caller backfill", "Trigger token refresh", "Send test alert"].map((label) => (
            <button
              key={label}
              disabled
              title="Requires a connected worker (WORKER_HEALTH_URL + admin API) — lands with worker wiring; disabled rather than faked."
              className="cursor-not-allowed rounded border border-line px-2.5 py-1 text-[11px] text-dim opacity-60"
            >
              {label}
            </button>
          ))}
        </div>
        <p className="border-t border-line px-4 py-2 text-[11px] text-warn">
          These controls are disabled until the worker admin API is connected — no fake success states.
        </p>
      </Card>
    </div>
  );
}
