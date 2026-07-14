// Mode-gated data facade (P0 §4).
//
// demo mode → the seeded dataset (./demo, ./seed).
// live mode → seeded records are STRUCTURALLY UNREACHABLE from every page:
//   collections export empty, lookups export throwing guards. Live pages render
//   real database records (as those queries land) or honest empty states —
//   never demo rows. This module is the single switch enforcing that rule.

import * as demo from "./demo";
import { getAppMode } from "../mode";
import type { Call, Caller, ConvergenceEvent, Narrative, Token } from "../types";
import type { CallerAlphaResult } from "../scoring/callerAlpha";
import type { RunnerResult } from "../scoring/runnerProbability";

export type { FeedItem, Board, BoardRow } from "./demo";
export const APP_MODE = getAppMode();
const live = APP_MODE === "live";

function liveGuard(name: string): never {
  throw new Error(
    `${name}() was called in live mode without a database-backed record. ` +
      `Live mode must never read seeded data — this guard exists to fail loudly instead of silently.`,
  );
}

export const NOW: number = live ? Date.now() : demo.NOW;

export const tokens: Token[] = live ? [] : demo.tokens;
export const tokenById: Map<string, Token> = live ? new Map() : demo.tokenById;
export const callers: Caller[] = live ? [] : demo.callers;
export const callerById: Map<string, Caller> = live ? new Map() : demo.callerById;
export const calls: Call[] = live ? [] : demo.calls;
export const narratives: Narrative[] = live ? [] : demo.narratives;
export const convergenceEvents: ConvergenceEvent[] = live ? [] : demo.convergenceEvents;
export const feed: demo.FeedItem[] = live ? [] : demo.feed;
export const investigations = live ? [] : demo.investigations;
export const alertRules = live ? [] : demo.alertRules;
export const alertEvents = live ? [] : demo.alertEvents;

// Board definitions are product configuration (titles/thresholds), not data —
// in live mode they render with empty rows until real calls exist.
export const boards: demo.Board[] = live
  ? demo.boards.map((b) => ({ ...b, rows: [] }))
  : demo.boards;

export const marketPulse = live
  ? {
      totalMentions24h: 0,
      mentionVelocity: "no data yet",
      fastestChain: "—",
      fastestNarrative: "—",
      strongSignals: 0,
      highRiskLaunches: 0,
      convergenceCount: 0,
    }
  : demo.marketPulse;

export const alphaOf: (callerId: string) => CallerAlphaResult = live
  ? () => liveGuard("alphaOf")
  : demo.alphaOf;

export const runnerOf: (tokenId: string) => RunnerResult = live
  ? () => liveGuard("runnerOf")
  : demo.runnerOf;

export const isProven: (callerId: string) => boolean = live ? () => false : demo.isProven;
