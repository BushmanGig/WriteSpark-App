import { LegalPage, ProvenanceLegend } from "@/components/LegalPage";
import { ALPHA_METHODOLOGY_VERSION } from "@/lib/scoring/callerAlpha";

export default function MethodologyPage() {
  return (
    <LegalPage title="Methodology" updated="2026-07-12">
      <p>
        Every score on AlphaCall CRM is decomposed, sample-sized and versioned. Current caller-scoring
        methodology: <span className="num text-ink">{ALPHA_METHODOLOGY_VERSION}</span>. Any change to
        weights, curves or penalties bumps the version; historical scores remain labelled with the version
        that produced them.
      </p>
      <h2>Caller Alpha Score (0–100)</h2>
      <ul>
        <li>Ten weighted components: historical return quality 20%, hit-rate consistency 15%, early timing 15%, liquidity-adjusted performance 10%, originality 10%, risk-adjusted performance 10%, recent performance 8%, thesis quality 5%, transparency &amp; disclosure 4%, account authenticity 3%.</li>
        <li>Penalties (deleted losing calls, late calls, undisclosed promotion patterns, rug involvement, unverifiable claims) subtract after the weighted sum, capped at 75% of it.</li>
        <li>Rates are Bayesian-shrunk toward population priors; profiles under 10 measurable calls are capped at Watchlist tier and display a 95% Wilson confidence interval.</li>
      </ul>
      <h2>Runner Probability Score (0–100)</h2>
      <p>
        A research ranking — <span className="font-semibold text-ink">not a prediction of returns</span>.
        Five component groups (social acceleration 25%, caller quality 20%, timing 15%, narrative strength
        15%, market quality 15%) plus explicit risk deductions. Every score ships with its positives,
        negatives, missing data, confidence and freshness.
      </p>
      <h2>Headline vs realistic vs executable return</h2>
      <ul>
        <li><span className="font-semibold text-ink">Headline multiple</span>: peak price after call ÷ price at call — raw and often untradeable.</li>
        <li><span className="font-semibold text-ink">Realistic multiple</span>: headline adjusted for entry/exit slippage at an assumed trade size, sell restrictions, token taxes, spike persistence and pool drains. Unknown tradability data is haircut conservatively, never ignored.</li>
        <li><span className="font-semibold text-ink">Executable return</span>: net percentage for the configured trade size after fees and failure probability. Assumptions are displayed wherever the number appears.</li>
      </ul>
      <h2>Convergence</h2>
      <p>
        Convergence strength weights caller independence over raw count — three genuinely independent calls
        outrank ten coordinated posts. Classifications use calibrated language: organic, possible
        coordinated campaign, confirmed sponsored campaign, copy-trading cascade, uncertain.
      </p>
      <h2>Information provenance</h2>
      <ProvenanceLegend />
    </LegalPage>
  );
}
