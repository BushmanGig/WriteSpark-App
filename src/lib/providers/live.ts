// Server-side singleton registry for live mode. Import only from server code.
import "server-only";
import { ProviderRegistry } from "./registry";
import { createDexScreenerAdapter } from "./adapters/dexscreener";
import { createGeckoTerminalAdapter } from "./adapters/geckoterminal";

let registry: ProviderRegistry | null = null;

export function liveRegistry(): ProviderRegistry {
  if (!registry) {
    registry = new ProviderRegistry();
    registry.register(createDexScreenerAdapter());
    registry.register(createGeckoTerminalAdapter());
    // Birdeye / Helius / Alchemy / GoPlus adapters register here once their
    // env keys exist — each returns isConfigured()=false until then, and the
    // registry routes around unconfigured providers automatically.
  }
  return registry;
}
