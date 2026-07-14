// Token risk-check engine (P0 §11).
// Every check resolves to pass | warning | critical | unknown with evidence,
// provider, timestamp, confidence and recheck time. UNKNOWN IS NEVER SAFE:
// missing data surfaces as "unknown", counts against the risk summary, and is
// listed explicitly — it is never displayed as a pass.

export type CheckStatus = "pass" | "warning" | "critical" | "unknown";

export interface RiskCheck {
  key: string;
  label: string;
  status: CheckStatus;
  evidence: string;
  provider: string | null;
  checkedAt: string;
  confidence: number; // 0-1
  recheckAt: string; // when this check should be re-run
}

export interface TokenSecurityInputs {
  provider: string | null; // e.g. 'goplus'; null = no security provider ran
  checkedAt?: string;
  honeypot?: boolean;
  buyTaxPct?: number;
  sellTaxPct?: number;
  transferPausable?: boolean;
  blacklistFunction?: boolean;
  mintAuthorityActive?: boolean;
  freezeAuthorityActive?: boolean;
  ownershipRenounced?: boolean;
  upgradeableProxy?: boolean;
  lpLockedPct?: number;
  lpBurnedPct?: number;
  top10HolderPct?: number;
  deployerHoldingPct?: number;
  bundledLaunch?: boolean;
  deployerPriorRugs?: number;
  washTradingScore?: number; // 0-100
  socialAccountAgeDays?: number;
  copycatTicker?: boolean;
}

interface Rule {
  key: string;
  label: string;
  evaluate: (x: TokenSecurityInputs) => { status: CheckStatus; evidence: string } | null; // null = data absent → unknown
  recheckMinutes: number;
}

const RULES: Rule[] = [
  {
    key: "honeypot", label: "Honeypot / sellability", recheckMinutes: 30,
    evaluate: (x) => x.honeypot === undefined ? null
      : x.honeypot ? { status: "critical", evidence: "Simulated sell failed — token flagged as honeypot" }
      : { status: "pass", evidence: "Simulated sell succeeded" },
  },
  {
    key: "buy_tax", label: "Buy tax", recheckMinutes: 60,
    evaluate: (x) => x.buyTaxPct === undefined ? null
      : x.buyTaxPct >= 10 ? { status: "critical", evidence: `Buy tax ${x.buyTaxPct}%` }
      : x.buyTaxPct > 3 ? { status: "warning", evidence: `Buy tax ${x.buyTaxPct}%` }
      : { status: "pass", evidence: `Buy tax ${x.buyTaxPct}%` },
  },
  {
    key: "sell_tax", label: "Sell tax", recheckMinutes: 60,
    evaluate: (x) => x.sellTaxPct === undefined ? null
      : x.sellTaxPct >= 10 ? { status: "critical", evidence: `Sell tax ${x.sellTaxPct}%` }
      : x.sellTaxPct > 3 ? { status: "warning", evidence: `Sell tax ${x.sellTaxPct}%` }
      : { status: "pass", evidence: `Sell tax ${x.sellTaxPct}%` },
  },
  {
    key: "transfer_pause", label: "Transfer pausing", recheckMinutes: 240,
    evaluate: (x) => x.transferPausable === undefined ? null
      : x.transferPausable ? { status: "critical", evidence: "Transfers can be paused by the contract" }
      : { status: "pass", evidence: "No pause function detected" },
  },
  {
    key: "blacklist", label: "Blacklist function", recheckMinutes: 240,
    evaluate: (x) => x.blacklistFunction === undefined ? null
      : x.blacklistFunction ? { status: "warning", evidence: "Contract can blacklist wallets" }
      : { status: "pass", evidence: "No blacklist function detected" },
  },
  {
    key: "mint_authority", label: "Mint authority", recheckMinutes: 240,
    evaluate: (x) => x.mintAuthorityActive === undefined ? null
      : x.mintAuthorityActive ? { status: "critical", evidence: "Mint authority active — supply can be inflated" }
      : { status: "pass", evidence: "Mint authority revoked" },
  },
  {
    key: "freeze_authority", label: "Freeze authority", recheckMinutes: 240,
    evaluate: (x) => x.freezeAuthorityActive === undefined ? null
      : x.freezeAuthorityActive ? { status: "critical", evidence: "Freeze authority active — accounts can be frozen" }
      : { status: "pass", evidence: "Freeze authority revoked" },
  },
  {
    key: "ownership", label: "Contract ownership", recheckMinutes: 240,
    evaluate: (x) => x.ownershipRenounced === undefined ? null
      : x.ownershipRenounced ? { status: "pass", evidence: "Ownership renounced" }
      : { status: "warning", evidence: "Owner retains contract control" },
  },
  {
    key: "proxy", label: "Upgradeable proxy", recheckMinutes: 240,
    evaluate: (x) => x.upgradeableProxy === undefined ? null
      : x.upgradeableProxy ? { status: "warning", evidence: "Contract is an upgradeable proxy — logic can change" }
      : { status: "pass", evidence: "Not a proxy" },
  },
  {
    key: "lp_security", label: "LP lock / burn", recheckMinutes: 120,
    evaluate: (x) => {
      if (x.lpLockedPct === undefined && x.lpBurnedPct === undefined) return null;
      const secured = (x.lpLockedPct ?? 0) + (x.lpBurnedPct ?? 0);
      return secured >= 90 ? { status: "pass", evidence: `${secured.toFixed(0)}% of LP locked/burned` }
        : secured >= 50 ? { status: "warning", evidence: `Only ${secured.toFixed(0)}% of LP secured` }
        : { status: "critical", evidence: `${secured.toFixed(0)}% of LP secured — liquidity is removable` };
    },
  },
  {
    key: "concentration", label: "Top-holder concentration", recheckMinutes: 60,
    evaluate: (x) => x.top10HolderPct === undefined ? null
      : x.top10HolderPct > 50 ? { status: "critical", evidence: `Top 10 wallets hold ${x.top10HolderPct.toFixed(1)}%` }
      : x.top10HolderPct > 30 ? { status: "warning", evidence: `Top 10 wallets hold ${x.top10HolderPct.toFixed(1)}%` }
      : { status: "pass", evidence: `Top 10 wallets hold ${x.top10HolderPct.toFixed(1)}%` },
  },
  {
    key: "deployer_holding", label: "Deployer holdings", recheckMinutes: 60,
    evaluate: (x) => x.deployerHoldingPct === undefined ? null
      : x.deployerHoldingPct > 10 ? { status: "critical", evidence: `Deployer holds ${x.deployerHoldingPct.toFixed(1)}%` }
      : x.deployerHoldingPct > 3 ? { status: "warning", evidence: `Deployer holds ${x.deployerHoldingPct.toFixed(1)}%` }
      : { status: "pass", evidence: `Deployer holds ${x.deployerHoldingPct.toFixed(1)}%` },
  },
  {
    key: "bundled_launch", label: "Bundled launch", recheckMinutes: 1440,
    evaluate: (x) => x.bundledLaunch === undefined ? null
      : x.bundledLaunch ? { status: "warning", evidence: "Supply bundled at launch across coordinated wallets" }
      : { status: "pass", evidence: "No launch bundling detected" },
  },
  {
    key: "deployer_history", label: "Deployer’s previous tokens", recheckMinutes: 1440,
    evaluate: (x) => x.deployerPriorRugs === undefined ? null
      : x.deployerPriorRugs > 0 ? { status: "critical", evidence: `Deployer linked to ${x.deployerPriorRugs} prior rugged/abandoned launch(es)` }
      : { status: "pass", evidence: "No prior rug history found for deployer" },
  },
  {
    key: "wash_trading", label: "Wash trading", recheckMinutes: 60,
    evaluate: (x) => x.washTradingScore === undefined ? null
      : x.washTradingScore > 60 ? { status: "critical", evidence: `Wash-trading score ${x.washTradingScore}/100` }
      : x.washTradingScore > 30 ? { status: "warning", evidence: `Wash-trading score ${x.washTradingScore}/100` }
      : { status: "pass", evidence: `Wash-trading score ${x.washTradingScore}/100` },
  },
  {
    key: "social_age", label: "Social-account age", recheckMinutes: 1440,
    evaluate: (x) => x.socialAccountAgeDays === undefined ? null
      : x.socialAccountAgeDays < 7 ? { status: "warning", evidence: `Official social account is ${x.socialAccountAgeDays} day(s) old` }
      : { status: "pass", evidence: `Official social account is ${x.socialAccountAgeDays} days old` },
  },
  {
    key: "copycat", label: "Copycat ticker/contract", recheckMinutes: 720,
    evaluate: (x) => x.copycatTicker === undefined ? null
      : x.copycatTicker ? { status: "warning", evidence: "Ticker collides with an existing higher-liquidity token" }
      : { status: "pass", evidence: "No copycat collision detected" },
  },
];

export function runRiskChecks(x: TokenSecurityInputs, now = () => new Date()): RiskCheck[] {
  const checkedAt = x.checkedAt ?? now().toISOString();
  return RULES.map((rule) => {
    const result = rule.evaluate(x);
    const recheckAt = new Date(new Date(checkedAt).getTime() + rule.recheckMinutes * 60_000).toISOString();
    if (result === null) {
      return {
        key: rule.key,
        label: rule.label,
        status: "unknown" as const,
        evidence: x.provider
          ? "Provider returned no data for this check"
          : "No security provider configured — check has not run",
        provider: x.provider,
        checkedAt,
        confidence: 0,
        recheckAt,
      };
    }
    return { key: rule.key, label: rule.label, ...result, provider: x.provider, checkedAt, confidence: x.provider ? 0.9 : 0.5, recheckAt };
  });
}

export interface RiskSummary {
  criticals: number;
  warnings: number;
  passes: number;
  unknowns: number;
  /** Overall verdict. Unknowns block a "clear" verdict — absence of data is
   * treated as risk, never as safety. */
  verdict: "critical" | "elevated" | "unclear" | "clear";
  headline: string;
}

export function summariseRisk(checks: RiskCheck[]): RiskSummary {
  const criticals = checks.filter((c) => c.status === "critical").length;
  const warnings = checks.filter((c) => c.status === "warning").length;
  const passes = checks.filter((c) => c.status === "pass").length;
  const unknowns = checks.filter((c) => c.status === "unknown").length;
  const verdict = criticals > 0 ? "critical" : warnings > 0 ? "elevated" : unknowns > 0 ? "unclear" : "clear";
  const headline =
    verdict === "critical" ? `${criticals} critical finding(s) — elevated risk indicators`
    : verdict === "elevated" ? `${warnings} warning(s), ${unknowns} check(s) without data`
    : verdict === "unclear" ? `No failures, but ${unknowns} check(s) have no data — do not treat as safe`
    : "All executed checks passed";
  return { criticals, warnings, passes, unknowns, verdict, headline };
}
