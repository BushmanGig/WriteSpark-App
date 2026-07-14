// Immutable at-call market snapshots (P0 §8).
// "Market cap at call" is ALWAYS the stored snapshot captured when the call
// was ingested — never recomputed from current market values. The database
// enforces append-only via tg_forbid_mutation; this module enforces it in
// process with Object.freeze and provides the single constructor.

import type { LiveMarketSnapshot } from "../providers/capabilities";

export interface AtCallSnapshot {
  readonly tokenChain: string;
  readonly tokenContract: string;
  readonly priceUsd: number | null;
  readonly marketCapUsd: number | null;
  readonly fdvUsd: number | null;
  readonly liquidityUsd: number | null;
  readonly volume24hUsd: number | null;
  readonly buys1h: number | null;
  readonly sells1h: number | null;
  readonly holderCount: number | null;
  readonly top10HolderPct: number | null;
  readonly pairAddress: string | null;
  readonly poolAgeSeconds: number | null;
  readonly provider: string;
  readonly providerTs: string | null;
  readonly ingestedAt: string;
  readonly calledAt: string;
  /** seconds between the post and the snapshot capture — large gaps lower confidence */
  readonly captureLagSeconds: number;
  readonly dataConfidence: number;
  readonly missingFields: readonly string[];
}

const MAX_TRUSTWORTHY_LAG_SECONDS = 15 * 60;

export function captureAtCallSnapshot(
  market: LiveMarketSnapshot,
  calledAtIso: string,
): AtCallSnapshot {
  const calledAt = new Date(calledAtIso).getTime();
  const ingested = new Date(market.ingestedAt).getTime();
  const lag = Math.max(0, Math.round((ingested - calledAt) / 1000));

  // Confidence degrades when the snapshot was captured long after the call —
  // the market may have moved; we record that honestly rather than pretending
  // the numbers are contemporaneous.
  const lagPenalty = lag > MAX_TRUSTWORTHY_LAG_SECONDS ? 0.3 : (lag / MAX_TRUSTWORTHY_LAG_SECONDS) * 0.2;
  const confidence = Math.max(0.1, Math.round((market.dataConfidence - lagPenalty) * 100) / 100);

  const poolAgeSeconds = market.poolCreatedAt
    ? Math.max(0, Math.round((calledAt - new Date(market.poolCreatedAt).getTime()) / 1000))
    : null;

  const snapshot: AtCallSnapshot = {
    tokenChain: market.chain,
    tokenContract: market.contractAddress,
    priceUsd: market.priceUsd,
    marketCapUsd: market.marketCapUsd,
    fdvUsd: market.fdvUsd,
    liquidityUsd: market.liquidityUsd,
    volume24hUsd: market.volume24hUsd,
    buys1h: market.buys1h,
    sells1h: market.sells1h,
    holderCount: market.holderCount,
    top10HolderPct: market.top10HolderPct,
    pairAddress: market.pairAddress,
    poolAgeSeconds,
    provider: market.provider,
    providerTs: market.providerTs,
    ingestedAt: market.ingestedAt,
    calledAt: calledAtIso,
    captureLagSeconds: lag,
    dataConfidence: confidence,
    missingFields: Object.freeze([...market.missingFields]),
  };
  return Object.freeze(snapshot);
}
