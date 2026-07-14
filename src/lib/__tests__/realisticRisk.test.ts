import { describe, expect, it } from "vitest";
import { defaultAssumptions, estimateRealistic, priceImpactPct, type TradeContext } from "../scoring/realisticReturn";
import { runRiskChecks, summariseRisk } from "../risk/checks";
import { ALPHA_METHODOLOGY_VERSION, computeCallerAlpha } from "../scoring/callerAlpha";

const healthy: TradeContext = {
  headlineMultiple: 10,
  entryLiquidityUsd: 300_000,
  exitLiquidityUsd: 400_000,
  peakDurationSeconds: 3600,
  volumeAtPeakUsd: 500_000,
  honeypotIndicated: false,
  sellRestricted: false,
  buyTaxPct: 0,
  sellTaxPct: 0,
  poolDrained: false,
};

describe("realistic return model", () => {
  it("keeps realistic <= headline and returns explicit assumptions", () => {
    const r = estimateRealistic(healthy);
    expect(r.realisticMultiple).toBeLessThanOrEqual(r.headlineMultiple);
    expect(r.realisticMultiple).toBeGreaterThan(8); // deep pool, long peak ⇒ small haircut
    expect(r.assumptions.tradeSizeUsd).toBe(defaultAssumptions().tradeSizeUsd);
    expect(r.factors.length).toBeGreaterThan(0);
  });

  it("zeroes credit for honeypots and drained pools", () => {
    expect(estimateRealistic({ ...healthy, honeypotIndicated: true }).realisticMultiple).toBe(0);
    expect(estimateRealistic({ ...healthy, poolDrained: true }).realisticMultiple).toBe(0);
  });

  it("heavily discounts one-candle spikes", () => {
    const spike = estimateRealistic({ ...healthy, peakDurationSeconds: 5, exitLiquidityUsd: 15_000 });
    expect(spike.realisticMultiple).toBeLessThan(healthy.headlineMultiple * 0.3);
  });

  it("treats unknown tradability data conservatively and lists unknowns", () => {
    const r = estimateRealistic({
      ...healthy,
      entryLiquidityUsd: null,
      exitLiquidityUsd: null,
      honeypotIndicated: null,
      sellRestricted: null,
      buyTaxPct: null,
      sellTaxPct: null,
      peakDurationSeconds: null,
    });
    expect(r.unknowns).toEqual(
      expect.arrayContaining(["honeypot status", "entry liquidity", "exit liquidity", "buy tax", "sell tax"]),
    );
    expect(r.realisticMultiple).toBeLessThan(healthy.headlineMultiple * 0.55); // stacked haircuts
  });

  it("scales trade size into slippage", () => {
    expect(priceImpactPct(500, 300_000)).toBeLessThan(1);
    expect(priceImpactPct(50_000, 20_000)).toBeGreaterThan(50);
    const bigTrade = estimateRealistic(healthy, { ...defaultAssumptions(), tradeSizeUsd: 50_000 });
    const smallTrade = estimateRealistic(healthy);
    expect(bigTrade.realisticMultiple).toBeLessThan(smallTrade.realisticMultiple);
  });

  it("applies taxes to the executable return", () => {
    const taxed = estimateRealistic({ ...healthy, buyTaxPct: 5, sellTaxPct: 5 });
    const clean = estimateRealistic(healthy);
    expect(taxed.realisticMultiple).toBeLessThan(clean.realisticMultiple);
    expect(taxed.executableReturnPct).toBeLessThan(clean.executableReturnPct);
  });
});

describe("risk check engine", () => {
  it("marks absent data as unknown — never as pass", () => {
    const checks = runRiskChecks({ provider: null });
    expect(checks.every((c) => c.status === "unknown")).toBe(true);
    const summary = summariseRisk(checks);
    expect(summary.verdict).toBe("unclear");
    expect(summary.headline).toMatch(/do not treat as safe/i);
  });

  it("grades checks with evidence, provider and recheck time", () => {
    const checks = runRiskChecks({
      provider: "goplus",
      checkedAt: "2026-07-12T10:00:00Z",
      honeypot: false,
      buyTaxPct: 0,
      sellTaxPct: 12,
      mintAuthorityActive: true,
      top10HolderPct: 34,
      lpLockedPct: 95,
    });
    const byKey = Object.fromEntries(checks.map((c) => [c.key, c]));
    expect(byKey.honeypot.status).toBe("pass");
    expect(byKey.sell_tax.status).toBe("critical");
    expect(byKey.mint_authority.status).toBe("critical");
    expect(byKey.concentration.status).toBe("warning");
    expect(byKey.lp_security.status).toBe("pass");
    expect(byKey.deployer_history.status).toBe("unknown"); // not supplied
    expect(byKey.honeypot.provider).toBe("goplus");
    expect(new Date(byKey.honeypot.recheckAt).getTime()).toBeGreaterThan(new Date("2026-07-12T10:00:00Z").getTime());
    const summary = summariseRisk(checks);
    expect(summary.verdict).toBe("critical");
    expect(summary.unknowns).toBeGreaterThan(0);
  });

  it("uses calibrated language, not accusations", () => {
    const summary = summariseRisk(runRiskChecks({ provider: "goplus", honeypot: true }));
    expect(summary.headline).toMatch(/elevated risk indicators/i);
    expect(summary.headline).not.toMatch(/scam|fraud/i);
  });
});

describe("scoring methodology versioning", () => {
  it("stamps every result with version and computed time", () => {
    const r = computeCallerAlpha([], {
      deletedLosingCalls: 0, lateCallRatio: 0, simultaneousCallMax: 0,
      undisclosedAdProbability: 0, coordinationProbability: 0, botFollowerProbability: 0,
      rugInvolvementCount: 0, fakeScreenshotCount: 0, retroactiveEntryEdits: 0,
    });
    expect(r.methodologyVersion).toBe(ALPHA_METHODOLOGY_VERSION);
    expect(ALPHA_METHODOLOGY_VERSION).toMatch(/^caller-alpha\/\d+\.\d+\.\d+$/);
    expect(new Date(r.computedAt).getTime()).toBeGreaterThan(0);
  });
});
