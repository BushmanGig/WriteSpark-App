import { describe, expect, it } from "vitest";
import { parseDexScreenerPairs, createDexScreenerAdapter } from "../adapters/dexscreener";
import { parseGeckoTerminalToken } from "../adapters/geckoterminal";
import { ProviderRegistry } from "../registry";
import type { MarketSnapshotAdapter } from "../capabilities";

// Recorded DexScreener /latest/dex/tokens/{address} fixture (shape per API docs)
const DS_FIXTURE = {
  pairs: [
    {
      chainId: "solana",
      dexId: "raydium",
      pairAddress: "PAIRDEEP111",
      baseToken: { address: "TokenAAA", name: "Atlas the Capybara", symbol: "CAPY" },
      priceUsd: "0.00147",
      txns: { h1: { buys: 1240, sells: 610 } },
      volume: { h24: 4820000 },
      liquidity: { usd: 312000 },
      fdv: 1470000,
      marketCap: 1470000,
      pairCreatedAt: 1767000000000,
    },
    {
      chainId: "solana",
      dexId: "orca",
      pairAddress: "PAIRSHALLOW",
      baseToken: { address: "TokenAAA", name: "Atlas the Capybara", symbol: "CAPY" },
      priceUsd: "0.00149",
      liquidity: { usd: 9000 },
    },
    {
      chainId: "ethereum",
      pairAddress: "OTHERCHAIN",
      baseToken: { address: "TokenAAA", name: "Impostor", symbol: "CAPY" },
      priceUsd: "9.99",
      liquidity: { usd: 999999 },
    },
  ],
};

describe("DexScreener adapter", () => {
  it("picks the deepest pool on the requested chain only", () => {
    const s = parseDexScreenerPairs(DS_FIXTURE.pairs, "solana", "tokenaaa")!;
    expect(s.pairAddress).toBe("PAIRDEEP111"); // not the shallow orca pool
    expect(s.dex).toBe("raydium");
    expect(s.priceUsd).toBeCloseTo(0.00147);
    expect(s.marketCapUsd).toBe(1470000);
    expect(s.provider).toBe("dexscreener");
  });

  it("matches contract case-insensitively and returns null when absent", () => {
    expect(parseDexScreenerPairs(DS_FIXTURE.pairs, "base", "TokenAAA")).toBeNull();
    expect(parseDexScreenerPairs([], "solana", "TokenAAA")).toBeNull();
    expect(parseDexScreenerPairs(undefined, "solana", "TokenAAA")).toBeNull();
  });

  it("records missing fields instead of fabricating zeros", () => {
    const sparse = [{ chainId: "solana", baseToken: { address: "X" }, priceUsd: "1" }];
    const s = parseDexScreenerPairs(sparse, "solana", "x")!;
    expect(s.marketCapUsd).toBeNull();
    expect(s.missingFields).toContain("marketCapUsd");
    expect(s.missingFields).toContain("holderCount"); // never supplied by DexScreener
    expect(s.dataConfidence).toBeLessThan(0.95);
  });

  it("maps HTTP failures to typed provider errors", async () => {
    const failingFetch = (async () => new Response("nope", { status: 500 })) as typeof fetch;
    const adapter = createDexScreenerAdapter(failingFetch, "https://example.invalid");
    await expect(adapter.getSnapshot("solana", "abc")).rejects.toThrow(/http: status 500/);
  });
});

describe("GeckoTerminal adapter", () => {
  it("parses the token attributes payload", () => {
    const s = parseGeckoTerminalToken(
      {
        data: {
          attributes: {
            name: "Atlas the Capybara",
            symbol: "CAPY",
            price_usd: "0.00147",
            fdv_usd: "1470000",
            market_cap_usd: null,
            total_reserve_in_usd: "312000",
            volume_usd: { h24: "4820000" },
          },
        },
      },
      "solana",
      "TokenAAA",
    )!;
    expect(s.priceUsd).toBeCloseTo(0.00147);
    expect(s.marketCapUsd).toBeNull();
    expect(s.missingFields).toContain("marketCapUsd");
    expect(s.provider).toBe("geckoterminal");
  });
});

function fakeAdapter(id: string, behaviour: () => Promise<null>): MarketSnapshotAdapter {
  return {
    id,
    capabilities: ["market_snapshot"],
    chains: "all",
    priority: id === "primary" ? 1 : 2,
    timeoutMs: 1000,
    rateLimitPerMinute: null,
    estimatedMonthlyCostUsd: 0,
    isConfigured: () => true,
    getSnapshot: behaviour,
  };
}

describe("ProviderRegistry failover + circuit breaker", () => {
  it("fails over to the next provider by priority", async () => {
    const registry = new ProviderRegistry();
    registry.register(fakeAdapter("primary", async () => Promise.reject(new Error("down"))));
    registry.register(fakeAdapter("fallback", async () => null));
    const result = await registry.getMarketSnapshot("solana", "abc");
    expect(result).toBeNull(); // fallback answered (token unknown), no throw
    const statuses = registry.statuses();
    expect(statuses.find((s) => s.id === "primary")!.lastError).toBe("down");
    expect(statuses.find((s) => s.id === "fallback")!.lastSuccessAt).not.toBeNull();
  });

  it("opens the circuit after consecutive failures", async () => {
    const registry = new ProviderRegistry();
    registry.register(fakeAdapter("primary", async () => Promise.reject(new Error("down"))));
    for (let i = 0; i < 4; i++) {
      await registry.getMarketSnapshot("solana", "abc").catch(() => {});
    }
    expect(registry.statuses()[0].circuit).toBe("open");
    // circuit open + no other candidates ⇒ registry reports degraded, not silent fallback
    await expect(registry.getMarketSnapshot("solana", "abc")).rejects.toThrow(/no configured provider/);
  });

  it("throws (degraded) when nothing is configured — never silently falls back", async () => {
    const registry = new ProviderRegistry();
    await expect(registry.getMarketSnapshot("solana", "abc")).rejects.toThrow();
  });
});
