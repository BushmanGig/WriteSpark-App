// Provider registry: health tracking, circuit breaker, priority routing.
// Server-side only — never import from client components.

import type { ChainId } from "../types";
import {
  type Capability,
  type CircuitState,
  type LiveMarketSnapshot,
  type MarketSnapshotAdapter,
  ProviderError,
  type ProviderStatus,
} from "./capabilities";

interface HealthRecord {
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
  latencies: number[]; // rolling window
  requestsInWindow: number;
  windowStart: number;
  consecutiveFailures: number;
  circuit: CircuitState;
  circuitOpenedAt: number | null;
  enabled: boolean;
}

const CIRCUIT_THRESHOLD = 4; // consecutive failures before opening
const CIRCUIT_COOLDOWN_MS = 60_000; // then half-open probe
const WINDOW_MS = 60_000;

export class ProviderRegistry {
  private adapters: MarketSnapshotAdapter[] = [];
  private health = new Map<string, HealthRecord>();

  register(adapter: MarketSnapshotAdapter): void {
    this.adapters.push(adapter);
    this.health.set(adapter.id, {
      lastSuccessAt: null,
      lastFailureAt: null,
      lastError: null,
      latencies: [],
      requestsInWindow: 0,
      windowStart: Date.now(),
      consecutiveFailures: 0,
      circuit: "closed",
      circuitOpenedAt: null,
      enabled: true,
    });
  }

  setEnabled(id: string, enabled: boolean): void {
    const h = this.health.get(id);
    if (h) h.enabled = enabled;
  }

  setPriority(id: string, priority: number): void {
    const a = this.adapters.find((x) => x.id === id);
    if (a) a.priority = priority;
  }

  private candidates(capability: Capability, chain: ChainId): MarketSnapshotAdapter[] {
    return this.adapters
      .filter(
        (a) =>
          a.capabilities.includes(capability) &&
          (a.chains === "all" || a.chains.includes(chain)) &&
          a.isConfigured() &&
          this.health.get(a.id)!.enabled &&
          this.circuitAllows(a.id),
      )
      .sort((x, y) => x.priority - y.priority);
  }

  private circuitAllows(id: string): boolean {
    const h = this.health.get(id)!;
    if (h.circuit === "closed") return true;
    if (h.circuit === "open" && Date.now() - (h.circuitOpenedAt ?? 0) > CIRCUIT_COOLDOWN_MS) {
      h.circuit = "half_open"; // allow one probe
      return true;
    }
    return h.circuit === "half_open";
  }

  private recordSuccess(id: string, latencyMs: number): void {
    const h = this.health.get(id)!;
    h.lastSuccessAt = new Date().toISOString();
    h.consecutiveFailures = 0;
    h.circuit = "closed";
    h.circuitOpenedAt = null;
    h.latencies.push(latencyMs);
    if (h.latencies.length > 50) h.latencies.shift();
    this.bumpWindow(h);
  }

  private recordFailure(id: string, err: unknown): void {
    const h = this.health.get(id)!;
    h.lastFailureAt = new Date().toISOString();
    h.lastError = err instanceof Error ? err.message : String(err);
    h.consecutiveFailures += 1;
    this.bumpWindow(h);
    if (h.consecutiveFailures >= CIRCUIT_THRESHOLD || h.circuit === "half_open") {
      h.circuit = "open";
      h.circuitOpenedAt = Date.now();
    }
  }

  private bumpWindow(h: HealthRecord): void {
    const now = Date.now();
    if (now - h.windowStart > WINDOW_MS) {
      h.windowStart = now;
      h.requestsInWindow = 0;
    }
    h.requestsInWindow += 1;
  }

  /** Fetch a market snapshot with automatic provider failover.
   * Returns null when no provider has the token; throws when every candidate
   * provider failed (degraded state — caller must surface it, never fall back
   * to demo data). */
  async getMarketSnapshot(chain: ChainId, contractAddress: string): Promise<LiveMarketSnapshot | null> {
    const candidates = this.candidates("market_snapshot", chain);
    if (candidates.length === 0) {
      throw new ProviderError("registry", "network", `no configured provider supports market_snapshot on ${chain}`);
    }
    let lastErr: unknown = null;
    for (const adapter of candidates) {
      const started = Date.now();
      try {
        const result = await adapter.getSnapshot(chain, contractAddress);
        this.recordSuccess(adapter.id, Date.now() - started);
        return result;
      } catch (err) {
        this.recordFailure(adapter.id, err);
        lastErr = err;
      }
    }
    throw lastErr instanceof Error
      ? lastErr
      : new ProviderError("registry", "network", "all providers failed");
  }

  statuses(): ProviderStatus[] {
    return this.adapters
      .slice()
      .sort((a, b) => a.priority - b.priority)
      .map((a) => {
        const h = this.health.get(a.id)!;
        const sorted = [...h.latencies].sort((x, y) => x - y);
        return {
          id: a.id,
          enabled: h.enabled,
          configured: a.isConfigured(),
          capabilities: a.capabilities,
          chains: a.chains,
          priority: a.priority,
          lastSuccessAt: h.lastSuccessAt,
          lastFailureAt: h.lastFailureAt,
          lastError: h.lastError,
          latencyMsP50: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null,
          requestsInWindow: h.requestsInWindow,
          rateLimitPerMinute: a.rateLimitPerMinute,
          estimatedMonthlyCostUsd: a.estimatedMonthlyCostUsd,
          retryPolicy: { maxAttempts: 3, backoffMs: 500 },
          timeoutMs: a.timeoutMs,
          circuit: h.circuit,
        };
      });
  }
}
