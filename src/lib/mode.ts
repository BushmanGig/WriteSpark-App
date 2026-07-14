// Application mode (P0 §4). Demo and live data are strictly separated:
//  * demo  — seeded dataset only; no external calls; no auth requirement.
//  * live  — database records only. Seeded records are structurally
//            unreachable (src/lib/data exports empty collections), so live
//            mode can never silently fall back to demo data.
// Live sub-states, derived at render time:
//  * live      — database configured and reachable, providers healthy
//  * degraded  — running, but one or more required services unavailable
//  * offline   — database not configured/reachable; nothing can persist

export type AppMode = "demo" | "live";
export type AppStatus = "demo" | "live" | "degraded" | "offline";

export function getAppMode(env: NodeJS.ProcessEnv = process.env): AppMode {
  return env.APP_MODE === "live" ? "live" : "demo";
}

export interface StatusInputs {
  mode: AppMode;
  databaseConfigured: boolean;
  databaseReachable: boolean | null; // null = not yet checked
  unavailableProviders: string[];
}

export function deriveAppStatus(x: StatusInputs): {
  status: AppStatus;
  detail: string;
} {
  if (x.mode === "demo") {
    return { status: "demo", detail: "Seeded dataset. No external calls. Not investment data." };
  }
  if (!x.databaseConfigured || x.databaseReachable === false) {
    return {
      status: "offline",
      detail: x.databaseConfigured
        ? "Database unreachable — user data cannot load or persist."
        : "Database not configured (set NEXT_PUBLIC_SUPABASE_URL / keys).",
    };
  }
  if (x.unavailableProviders.length > 0) {
    return {
      status: "degraded",
      detail: `Providers unavailable: ${x.unavailableProviders.join(", ")}. Affected data is stale or missing — never substituted with demo records.`,
    };
  }
  return { status: "live", detail: "All systems nominal." };
}

export function isSupabaseConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}
