// Realistic-return model (P0 §10). Three separate values, never conflated:
//   headline    — peak ÷ at-call price, raw
//   realistic   — liquidity/tradability-adjusted multiple
//   executable  — net % return after fees, taxes and failure probability for
//                 the configured trade size
// Assumptions are explicit, admin-configurable, and returned with every
// estimate so the UI can display them.

export interface RealisticAssumptions {
  tradeSizeUsd: number;
  maxAcceptableSlippagePct: number; // orders above this are treated as unfillable
  networkFeeUsd: number;
  failedTxProbability: number; // 0-1, chain congestion / MEV losses
}

export function defaultAssumptions(env: NodeJS.ProcessEnv = process.env): RealisticAssumptions {
  return {
    tradeSizeUsd: Number(env.ASSUMED_TRADE_SIZE_USD ?? 500),
    maxAcceptableSlippagePct: Number(env.ASSUMED_MAX_SLIPPAGE_PCT ?? 15),
    networkFeeUsd: 2,
    failedTxProbability: 0.05,
  };
}

export interface TradeContext {
  headlineMultiple: number;
  entryLiquidityUsd: number | null;
  exitLiquidityUsd: number | null; // liquidity around the peak
  peakDurationSeconds: number | null; // how long price held near peak
  volumeAtPeakUsd: number | null;
  honeypotIndicated: boolean | null; // null = unknown
  sellRestricted: boolean | null;
  buyTaxPct: number | null;
  sellTaxPct: number | null;
  poolDrained: boolean;
}

export interface RealisticFactor {
  key: string;
  label: string;
  multiplier: number; // applied to headline
  note: string;
}

export interface RealisticEstimate {
  headlineMultiple: number;
  realisticMultiple: number;
  executableReturnPct: number; // net, for assumptions.tradeSizeUsd
  factors: RealisticFactor[];
  assumptions: RealisticAssumptions;
  unknowns: string[]; // inputs we did not have — displayed, never hidden
}

/** Constant-product price impact approximation for a trade of `size` against
 * pooled liquidity `liq` (both USD): impact ≈ size / (size + liq/2). */
export function priceImpactPct(sizeUsd: number, liquidityUsd: number): number {
  if (liquidityUsd <= 0) return 100;
  return Math.min(100, (sizeUsd / (sizeUsd + liquidityUsd / 2)) * 100);
}

export function estimateRealistic(ctx: TradeContext, assumptions = defaultAssumptions()): RealisticEstimate {
  const factors: RealisticFactor[] = [];
  const unknowns: string[] = [];
  const note = (key: string, label: string, multiplier: number, text: string) =>
    factors.push({ key, label, multiplier: Math.round(multiplier * 1000) / 1000, note: text });

  // Hard tradability gates — unknown is NOT treated as tradeable-with-full-credit
  if (ctx.poolDrained) {
    note("rug", "Pool drained", 0, "Liquidity removed — realistic exit value ≈ 0 after event");
  }
  if (ctx.honeypotIndicated === true || ctx.sellRestricted === true) {
    note("honeypot", "Sell restricted", 0, "Position could not be exited — no credit for paper gains");
  }
  if (ctx.honeypotIndicated === null) unknowns.push("honeypot status");
  if (ctx.sellRestricted === null) unknowns.push("sell restrictions");

  // Entry slippage
  if (ctx.entryLiquidityUsd === null) {
    unknowns.push("entry liquidity");
    note("entry_liq_unknown", "Entry liquidity unknown", 0.7, "Conservative 30% haircut applied for missing entry-liquidity data");
  } else {
    const impact = priceImpactPct(assumptions.tradeSizeUsd, ctx.entryLiquidityUsd);
    if (impact > assumptions.maxAcceptableSlippagePct) {
      note("entry_unfillable", "Entry unfillable at size", 0.5, `Entry impact ${impact.toFixed(1)}% exceeds ${assumptions.maxAcceptableSlippagePct}% cap — partial fill assumed`);
    } else {
      note("entry_slippage", "Entry slippage", 1 - impact / 100, `~${impact.toFixed(1)}% impact on $${assumptions.tradeSizeUsd} entry`);
    }
  }

  // Exit slippage at peak
  if (ctx.exitLiquidityUsd === null) {
    unknowns.push("exit liquidity");
    note("exit_liq_unknown", "Exit liquidity unknown", 0.7, "Conservative 30% haircut for missing exit-liquidity data");
  } else {
    const exitValue = assumptions.tradeSizeUsd * ctx.headlineMultiple;
    const impact = priceImpactPct(exitValue, ctx.exitLiquidityUsd);
    note("exit_slippage", "Exit slippage", Math.max(0.05, 1 - impact / 100), `~${impact.toFixed(1)}% impact selling $${Math.round(exitValue)} into pool`);
  }

  // Spike persistence — a 1-candle wick is not an exit opportunity
  if (ctx.peakDurationSeconds === null) {
    unknowns.push("peak duration");
  } else if (ctx.peakDurationSeconds < 60) {
    note("spike", "Untradeable spike", 0.25, `Peak held <60s — realistic exit assumes the level after the wick`);
  } else if (ctx.peakDurationSeconds < 600) {
    note("short_peak", "Short-lived peak", 0.7, "Peak held under 10 minutes — partial exit assumed");
  }
  if (ctx.volumeAtPeakUsd !== null && ctx.volumeAtPeakUsd < assumptions.tradeSizeUsd * 5) {
    note("thin_peak_volume", "Thin volume at peak", 0.6, "Volume near peak too thin to absorb the exit");
  }

  // Taxes
  const buyTax = ctx.buyTaxPct ?? 0;
  const sellTax = ctx.sellTaxPct ?? 0;
  if (ctx.buyTaxPct === null) unknowns.push("buy tax");
  if (ctx.sellTaxPct === null) unknowns.push("sell tax");
  if (buyTax + sellTax > 0) {
    note("taxes", "Token taxes", (1 - buyTax / 100) * (1 - sellTax / 100), `${buyTax}% buy / ${sellTax}% sell tax`);
  }

  const gross = factors.reduce((m, f) => m * f.multiplier, ctx.headlineMultiple);
  // Realistic multiple can never exceed headline and never drops below zero.
  const realistic = Math.max(0, Math.min(ctx.headlineMultiple, Math.round(gross * 100) / 100));

  // Executable net return for the configured size
  const grossProceeds = assumptions.tradeSizeUsd * realistic;
  const fees = assumptions.networkFeeUsd * 2;
  const expectedProceeds = grossProceeds * (1 - assumptions.failedTxProbability);
  const executableReturnPct =
    Math.round(((expectedProceeds - fees - assumptions.tradeSizeUsd) / assumptions.tradeSizeUsd) * 1000) / 10;

  return { headlineMultiple: ctx.headlineMultiple, realisticMultiple: realistic, executableReturnPct, factors, assumptions, unknowns };
}
