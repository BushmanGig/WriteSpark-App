import { beforeEach, describe, expect, it } from "vitest";
import {
  __resetDeliveryCache,
  canonicalKey,
  decideIngest,
  fingerprint,
  normaliseText,
  timestampBucket,
  type IncomingPost,
} from "../ingest/dedupe";
import { captureAtCallSnapshot } from "../ingest/snapshot";
import type { LiveMarketSnapshot } from "../providers/capabilities";

const base: IncomingPost = {
  platform: "x",
  platformPostId: "1900000000000001",
  canonicalAuthorId: "u123",
  text: "Accumulating $CAPY here. Contract: CapyA71s https://t.co/abc123",
  extractedContract: "CapyA71sVn3mQx9dTz4hUuJ2kR8pWfE6yLbN5cD1aGh4",
  parentPlatformPostId: null,
  kind: "original",
  postedAt: "2026-07-12T10:00:00Z",
};

beforeEach(() => __resetDeliveryCache());

describe("dedup engine", () => {
  it("primary key is platform + platform_post_id", () => {
    expect(canonicalKey("x", "42")).toBe("x:42");
  });

  it("normalises text: urls, case, whitespace, zero-width", () => {
    expect(normaliseText("HELLO   world https://t.co/xyz ​!")).toBe("hello world !");
  });

  it("fingerprints are stable across url/tracking variations and time jitter", () => {
    const a = fingerprint(base);
    const b = fingerprint({
      ...base,
      platformPostId: "1900000000000002", // different id (replay)
      text: "Accumulating $CAPY here. Contract: CapyA71s https://t.co/DIFFERENT",
      postedAt: "2026-07-12T10:04:59Z", // same 10-min bucket
    });
    expect(a).toBe(b);
    // different bucket ⇒ different fingerprint
    expect(fingerprint({ ...base, postedAt: "2026-07-12T11:00:00Z" })).not.toBe(a);
    expect(timestampBucket("2026-07-12T10:00:00Z")).toBe(timestampBucket("2026-07-12T10:09:59Z"));
  });

  it("inserts a brand-new post", () => {
    const d = decideIngest(base, null, null);
    expect(d).toMatchObject({ action: "insert", kind: "original" });
  });

  it("skips provider retries of an already-stored post id", () => {
    const existing = { platform: "x" as const, platformPostId: base.platformPostId, dedupeFingerprint: fingerprint(base), text: base.text };
    expect(decideIngest(base, existing, existing)).toMatchObject({
      action: "skip_duplicate",
      reason: "provider_retry",
    });
  });

  it("skips replays under a NEW post id via the secondary fingerprint", () => {
    const existing = { platform: "x" as const, platformPostId: "OLD_ID", dedupeFingerprint: fingerprint(base), text: base.text };
    const replay = { ...base, platformPostId: "NEW_ID" };
    expect(decideIngest(replay, null, existing)).toMatchObject({
      action: "skip_duplicate",
      reason: "fingerprint_match",
    });
  });

  it("skips duplicate webhook deliveries by delivery id", () => {
    const first = decideIngest({ ...base, deliveryId: "d-1" }, null, null);
    expect(first.action).toBe("insert");
    const second = decideIngest({ ...base, platformPostId: "other", deliveryId: "d-1" }, null, null);
    expect(second).toMatchObject({ action: "skip_duplicate", reason: "duplicate_webhook" });
  });

  it("records edits as versions and deletes as deletion facts", () => {
    const existing = { platform: "x" as const, platformPostId: base.platformPostId, dedupeFingerprint: fingerprint(base), text: base.text };
    expect(decideIngest({ ...base, isEdit: true, text: "Edited: now bearish on $CAPY" }, existing, null).action).toBe("record_edit");
    expect(decideIngest({ ...base, isDelete: true }, existing, null).action).toBe("record_delete");
  });

  it("differentiates replies/quotes/reposts on insert", () => {
    const reply = decideIngest({ ...base, platformPostId: "r1", kind: "reply", parentPlatformPostId: "p0" }, null, null);
    expect(reply).toMatchObject({ action: "insert", kind: "reply" });
  });
});

const market: LiveMarketSnapshot = {
  chain: "solana",
  contractAddress: "CapyA71s",
  name: "Atlas the Capybara",
  ticker: "CAPY",
  priceUsd: 0.00018,
  marketCapUsd: 180_000,
  fdvUsd: 180_000,
  liquidityUsd: 95_000,
  volume24hUsd: 400_000,
  buys1h: 120,
  sells1h: 60,
  holderCount: null,
  top10HolderPct: null,
  pairAddress: "PAIR1",
  dex: "raydium",
  poolCreatedAt: "2026-07-12T08:00:00Z",
  provider: "dexscreener",
  providerTs: null,
  ingestedAt: "2026-07-12T10:00:30Z",
  dataConfidence: 0.95,
  missingFields: ["holderCount", "top10HolderPct"],
};

describe("at-call snapshots", () => {
  it("captures immutable snapshot with provenance and lag", () => {
    const s = captureAtCallSnapshot(market, "2026-07-12T10:00:00Z");
    expect(s.marketCapUsd).toBe(180_000);
    expect(s.provider).toBe("dexscreener");
    expect(s.captureLagSeconds).toBe(30);
    expect(s.poolAgeSeconds).toBe(7200);
    expect(s.missingFields).toContain("holderCount");
    expect(Object.isFrozen(s)).toBe(true);
    expect(() => {
      (s as { marketCapUsd: number | null }).marketCapUsd = 999;
    }).toThrow();
  });

  it("degrades confidence when the snapshot lags the call badly", () => {
    const late = captureAtCallSnapshot({ ...market, ingestedAt: "2026-07-12T11:00:00Z" }, "2026-07-12T10:00:00Z");
    const prompt = captureAtCallSnapshot(market, "2026-07-12T10:00:00Z");
    expect(late.dataConfidence).toBeLessThan(prompt.dataConfidence);
    expect(late.captureLagSeconds).toBe(3600);
  });
});
