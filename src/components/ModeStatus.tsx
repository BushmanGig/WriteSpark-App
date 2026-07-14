import { deriveAppStatus, getAppMode, isSupabaseConfigured, type AppStatus } from "@/lib/mode";

// Application status indicator (P0 §4): DEMO DATA / LIVE DATA / DEGRADED /
// OFFLINE. Rendered server-side in the header of every screen, plus an
// explanatory banner. Live mode never silently shows seeded records — the
// data facade (src/lib/data) enforces it; this component explains it.

const STYLE: Record<AppStatus, { label: string; cls: string; dot: string }> = {
  demo: { label: "DEMO DATA", cls: "border-warn/50 text-warn bg-warn/10", dot: "bg-warn" },
  live: { label: "LIVE DATA", cls: "border-signal/50 text-signal bg-signal/10", dot: "bg-signal" },
  degraded: { label: "DEGRADED", cls: "border-warn/60 text-warn bg-warn/15", dot: "bg-warn" },
  offline: { label: "OFFLINE", cls: "border-danger/60 text-danger bg-danger/10", dot: "bg-danger" },
};

export function currentStatus() {
  const mode = getAppMode();
  return deriveAppStatus({
    mode,
    databaseConfigured: isSupabaseConfigured(),
    databaseReachable: null, // health-checked on /settings/system-health
    unavailableProviders: [],
  });
}

export function ModePill() {
  const { status, detail } = currentStatus();
  const s = STYLE[status];
  return (
    <span
      title={detail}
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-bold tracking-wide ${s.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden />
      {s.label}
    </span>
  );
}

export function ModeBanner({ generatedAt }: { generatedAt: number }) {
  const { status, detail } = currentStatus();
  if (status === "demo") {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-warn/40 bg-warn/10 px-3 py-1.5 text-[11px] text-warn">
        <span className="font-semibold uppercase tracking-wide">Demo data</span>
        <span className="text-dim">
          Seeded dataset served through the typed provider interfaces — no external calls, not
          investment data. Dataset generated {new Date(generatedAt).toISOString().slice(0, 16).replace("T", " ")} UTC ·
          source: seed v1. Set APP_MODE=live with a configured database to switch.
        </span>
      </div>
    );
  }
  if (status === "live") return null;
  return (
    <div
      className={`rounded-md border px-3 py-1.5 text-[11px] ${
        status === "offline" ? "border-danger/50 bg-danger/10 text-danger" : "border-warn/40 bg-warn/10 text-warn"
      }`}
    >
      <span className="font-semibold uppercase tracking-wide">{status}</span>{" "}
      <span className="text-dim">{detail}</span>
    </div>
  );
}
