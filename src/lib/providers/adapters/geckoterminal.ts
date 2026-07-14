// GeckoTerminal adapter — market_snapshot fallback. Public API, no key
// (30 req/min unauthenticated). Docs: https://api.geckoterminal.com/docs

import type { ChainId } from "../../types";
import {
  type LiveMarketSnapshot,
  type MarketSnapshotAdapter,
  ProviderError,
} from "../capabilities";

const CHAIN_TO_NETWORK: Record<ChainId, string | null> = {
  solana: "solana",
  ethereum: "eth",
  base: "base",
  robinhood: null,
};

interface GtTokenResponse {
  data?: {
    attributes?: {
      name?: string;
      symbol?: string;
      price_usd?: string;
      fdv_usd?: string;
      market_cap_usd?: string | null;
      total_reserve_in_usd?: string;
      volume_usd?: { h24?: string };
    };
  };
}

export function parseGeckoTerminalToken(
  body: GtTokenResponse,
  chain: ChainId,
  contractAddress: string,
  now: () => string = () => new Date().toISOString(),
): LiveMarketSnapshot | null {
  const a = body.data?.attributes;
  if (!a) return null;
  const missing: string[] = [];
  const num = (v: string | null | undefined, field: string): number | null => {
    const n = v === null || v === undefined ? NaN : Number(v);
    if (Number.isNaN(n)) {
      missing.push(field);
      return null;
    }
    return n;
  };
  return {
    chain,
    contractAddress,
    name: a.name ?? null,
    ticker: a.symbol ?? null,
    priceUsd: num(a.price_usd, "priceUsd"),
    marketCapUsd: num(a.market_cap_usd, "marketCapUsd"),
    fdvUsd: num(a.fdv_usd, "fdvUsd"),
    liquidityUsd: num(a.total_reserve_in_usd, "liquidityUsd"),
    volume24hUsd: num(a.volume_usd?.h24, "volume24hUsd"),
    buys1h: null,
    sells1h: null,
    holderCount: null,
    top10HolderPct: null,
    pairAddress: null,
    dex: null,
    poolCreatedAt: null,
    provider: "geckoterminal",
    providerTs: null,
    ingestedAt: now(),
    dataConfidence: missing.length === 0 ? 0.85 : Math.max(0.35, 0.85 - missing.length * 0.1),
    missingFields: [...missing, "buys1h", "sells1h", "holderCount", "top10HolderPct"],
  };
}

export function createGeckoTerminalAdapter(
  fetchImpl: typeof fetch = fetch,
  baseUrl = process.env.GECKOTERMINAL_BASE_URL ?? "https://api.geckoterminal.com/api/v2",
): MarketSnapshotAdapter {
  return {
    id: "geckoterminal",
    capabilities: ["market_snapshot"],
    chains: ["solana", "ethereum", "base"],
    priority: 20, // after DexScreener
    timeoutMs: 8_000,
    rateLimitPerMinute: 30,
    estimatedMonthlyCostUsd: 0,
    isConfigured: () => true,

    async getSnapshot(chain, contractAddress) {
      const network = CHAIN_TO_NETWORK[chain];
      if (!network) return null;
      const url = `${baseUrl}/networks/${network}/tokens/${encodeURIComponent(contractAddress)}`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
      try {
        const res = await fetchImpl(url, {
          signal: ctrl.signal,
          headers: { accept: "application/json" },
        });
        if (res.status === 404) return null;
        if (res.status === 429) throw new ProviderError("geckoterminal", "rate_limited", "429");
        if (!res.ok) throw new ProviderError("geckoterminal", "http", `status ${res.status}`);
        return parseGeckoTerminalToken((await res.json()) as GtTokenResponse, chain, contractAddress);
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        if ((err as Error).name === "AbortError")
          throw new ProviderError("geckoterminal", "timeout", `${this.timeoutMs}ms`);
        throw new ProviderError("geckoterminal", "network", (err as Error).message);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
