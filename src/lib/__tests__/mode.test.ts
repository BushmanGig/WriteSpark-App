import { describe, expect, it, vi } from "vitest";
import { deriveAppStatus, getAppMode, isSupabaseConfigured } from "../mode";

describe("app mode", () => {
  it("defaults to demo and only 'live' switches it", () => {
    expect(getAppMode({} as unknown as NodeJS.ProcessEnv)).toBe("demo");
    expect(getAppMode({ APP_MODE: "demo" } as unknown as NodeJS.ProcessEnv)).toBe("demo");
    expect(getAppMode({ APP_MODE: "banana" } as unknown as NodeJS.ProcessEnv)).toBe("demo");
    expect(getAppMode({ APP_MODE: "live" } as unknown as NodeJS.ProcessEnv)).toBe("live");
  });

  it("derives DEMO status in demo mode regardless of services", () => {
    expect(
      deriveAppStatus({ mode: "demo", databaseConfigured: false, databaseReachable: null, unavailableProviders: ["x"] })
        .status,
    ).toBe("demo");
  });

  it("live without a database is OFFLINE, never a silent demo fallback", () => {
    const r = deriveAppStatus({
      mode: "live",
      databaseConfigured: false,
      databaseReachable: null,
      unavailableProviders: [],
    });
    expect(r.status).toBe("offline");
    expect(r.detail).toMatch(/not configured/i);
  });

  it("live with failing providers is DEGRADED and names them", () => {
    const r = deriveAppStatus({
      mode: "live",
      databaseConfigured: true,
      databaseReachable: true,
      unavailableProviders: ["dexscreener", "x_api"],
    });
    expect(r.status).toBe("degraded");
    expect(r.detail).toContain("dexscreener");
    expect(r.detail).toMatch(/never substituted with demo/i);
  });

  it("live with everything healthy is LIVE", () => {
    expect(
      deriveAppStatus({ mode: "live", databaseConfigured: true, databaseReachable: true, unavailableProviders: [] })
        .status,
    ).toBe("live");
  });

  it("detects supabase configuration", () => {
    expect(isSupabaseConfigured({} as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(
      isSupabaseConfigured({
        NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
      } as unknown as NodeJS.ProcessEnv),
    ).toBe(true);
  });
});

describe("live-mode data facade", () => {
  it("exports empty collections and throwing guards in live mode", async () => {
    vi.resetModules();
    process.env.APP_MODE = "live";
    try {
      const mod = await import("../data/index");
      expect(mod.APP_MODE).toBe("live");
      expect(mod.tokens).toHaveLength(0);
      expect(mod.callers).toHaveLength(0);
      expect(mod.feed).toHaveLength(0);
      expect(mod.alertEvents).toHaveLength(0);
      expect(mod.marketPulse.totalMentions24h).toBe(0);
      expect(mod.boards.every((b) => b.rows.length === 0)).toBe(true);
      expect(() => mod.alphaOf("c-solwhisper")).toThrow(/live mode/i);
      expect(() => mod.runnerOf("t-capy")).toThrow(/live mode/i);
      expect(mod.isProven("c-solwhisper")).toBe(false);
    } finally {
      delete process.env.APP_MODE;
      vi.resetModules();
    }
  });

  it("serves the seeded dataset in demo mode", async () => {
    vi.resetModules();
    delete process.env.APP_MODE;
    const mod = await import("../data/index");
    expect(mod.APP_MODE).toBe("demo");
    expect(mod.tokens.length).toBeGreaterThan(0);
    expect(mod.callers.length).toBeGreaterThan(0);
  });
});
