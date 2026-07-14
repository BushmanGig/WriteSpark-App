// Capability-based provider model (P0 §5). Adapters declare capabilities;
// the registry routes each request to the highest-priority healthy adapter
// that supports the capability + chain. Secrets are read server-side only.

import type { ChainId } from "../types";

export type Capability =
  | "social_search"
  | "social_stream"
  | "social_profile"
  | "token_discovery"
  | "market_snapshot"
  | "price_stream"
  | "trade_stream"
  | "holder_analysis"
  | "token_security"
  | "wallet_activity"
  | "notification_delivery";

export type CircuitState = "closed" | "open" | "half_open";

export interface ProviderStatus {
  id: string;
  enabled: boolean;
  configured: boolean; // credentials present (or none required)
  capabilities: Capability[];
  chains: ChainId[] | "all";
  priority: number; // lower = preferred
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
  latencyMsP50: number | null;
  requestsInWindow: number;
  rateLimitPerMinute: number | null;
  estimatedMonthlyCostUsd: number;
  retryPolicy: { maxAttempts: number; backoffMs: number };
  timeoutMs: number;
  circuit: CircuitState;
}

/** Normalised market snapshot returned by any market provider.
 * `providerTs` is the provider's own timestamp; `missingFields` lists what the
 * provider could not supply — the UI must show unknowns as unknown, not zero. */
export interface LiveMarketSnapshot {
  chain: ChainId;
  contractAddress: string;
  name: string | null;
  ticker: string | null;
  priceUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  buys1h: number | null;
  sells1h: number | null;
  holderCount: number | null;
  top10HolderPct: number | null;
  pairAddress: string | null;
  dex: string | null;
  poolCreatedAt: string | null;
  provider: string;
  providerTs: string | null;
  ingestedAt: string;
  dataConfidence: number; // 0-1
  missingFields: string[];
}

export interface MarketSnapshotAdapter {
  id: string;
  capabilities: Capability[];
  chains: ChainId[] | "all";
  priority: number;
  timeoutMs: number;
  rateLimitPerMinute: number | null;
  estimatedMonthlyCostUsd: number;
  isConfigured(): boolean;
  getSnapshot(chain: ChainId, contractAddress: string): Promise<LiveMarketSnapshot | null>;
  searchTokens?(query: string): Promise<LiveMarketSnapshot[]>;
}

export class ProviderError extends Error {
  constructor(
    public providerId: string,
    public kind: "timeout" | "rate_limited" | "http" | "parse" | "network",
    message: string,
  ) {
    super(`[${providerId}] ${kind}: ${message}`);
  }
}
