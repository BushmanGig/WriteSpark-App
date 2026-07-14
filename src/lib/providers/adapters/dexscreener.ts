// DexScreener adapter — market_snapshot + token_discovery. Public API, no key.
// Docs: https://docs.dexscreener.com/api/reference
// Response parsing is covered by fixture tests (src/lib/providers/__tests__).

import type { ChainId } from "../../types";
import {
  type LiveMarketSnapshot,
  type MarketSnapshotAdapter,
  ProviderError,
} from "../capabilities";

const CHAIN_TO_DEXSCREENER: Record<ChainId, string> = {
  solana: "solana",
  ethereum: "ethereum",
  base: "base",
  robinhood: "robinhood", // not yet listed on DexScreener; requests will 404
};

interface DsPair {
  chainId: string;
  dexId?: string;
  pairAddress?: string;
  baseToken?: { address?: string; name?: string; symbol?: string };
  priceUsd?: string;
  txns?: { h1?: { buys?: number; sells?: number } };
  volume?: { h24?: number };
  liquidity?: { usd?: number };
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
}

export function parseDexScreenerPairs(
  pairs: DsPair[] | null | undefined,
  chain: ChainId,
  contractAddress: string,
  now: () => string = () => new Date().toISOString(),
): LiveMarketSnapshot | null {
  const chainId = CHAIN_TO_DEXSCREENER[chain];
  const matches = (pairs ?? []).filter(
    (p) =>
      p.chainId === chainId &&
      p.baseToken?.address?.toLowerCase() === contractAddress.toLowerCase(),
  );
  if (matches.length === 0) return null;

  // deepest pool is the canonical pair
  const best = matches.reduce((a, b) =>
    (b.liquidity?.usd ?? 0) > (a.liquidity?.usd ?? 0) ? b : a,
  );

  const missing: string[] = [];
  const num = (v: number | string | undefined | null, field: string): number | null => {
    const n = typeof v === "string" ? Number(v) : v;
    if (n === undefined || n === null || Number.isNaN(n)) {
      missing.push(field);
      return null;
    }
    return n;
  };

  const snapshot: LiveMarketSnapshot = {
    chain,
    contractAddress,
    name: best.baseToken?.name ?? null,
    ticker: best.baseToken?.symbol ?? null,
    priceUsd: num(best.priceUsd, "priceUsd"),
    marketCapUsd: num(best.marketCap, "marketCapUsd"),
    fdvUsd: num(best.fdv, "fdvUsd"),
    liquidityUsd: num(best.liquidity?.usd, "liquidityUsd"),
    volume24hUsd: num(best.volume?.h24, "volume24hUsd"),
    buys1h: num(best.txns?.h1?.buys, "buys1h"),
    sells1h: num(best.txns?.h1?.sells, "sells1h"),
    holderCount: null,
    top10HolderPct: null,
    pairAddress: best.pairAddress ?? null,
    dex: best.dexId ?? null,
    poolCreatedAt: best.pairCreatedAt ? new Date(best.pairCreatedAt).toISOString() : null,
    provider: "dexscreener",
    providerTs: null, // DexScreener does not return a server timestamp
    ingestedAt: now(),
    dataConfidence: missing.length === 0 ? 0.95 : Math.max(0.4, 0.95 - missing.length * 0.1),
    missingFields: [...missing, "holderCount", "top10HolderPct"], // never supplied by this provider
  };
  return snapshot;
}

export function createDexScreenerAdapter(
  fetchImpl: typeof fetch = fetch,
  baseUrl = process.env.DEXSCREENER_BASE_URL ?? "https://api.dexscreener.com",
): MarketSnapshotAdapter {
  return {
    id: "dexscreener",
    capabilities: ["market_snapshot", "token_discovery"],
    chains: ["solana", "ethereum", "base"],
    priority: 10,
    timeoutMs: 8_000,
    rateLimitPerMinute: 300,
    estimatedMonthlyCostUsd: 0,
    isConfigured: () => true, // public API — no key required

    async getSnapshot(chain, contractAddress) {
      const url = `${baseUrl}/latest/dex/tokens/${encodeURIComponent(contractAddress)}`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
      try {
        const res = await fetchImpl(url, { signal: ctrl.signal });
        if (res.status === 429) throw new ProviderError("dexscreener", "rate_limited", "429");
        if (!res.ok) throw new ProviderError("dexscreener", "http", `status ${res.status}`);
        const body = (await res.json()) as { pairs?: DsPair[] };
        return parseDexScreenerPairs(body.pairs, chain, contractAddress);
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        if ((err as Error).name === "AbortError")
          throw new ProviderError("dexscreener", "timeout", `${this.timeoutMs}ms`);
        throw new ProviderError("dexscreener", "network", (err as Error).message);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
