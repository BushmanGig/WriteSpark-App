import { LegalPage } from "@/components/LegalPage";

export default function RiskDisclosurePage() {
  return (
    <LegalPage title="Risk disclosure" updated="2026-07-12">
      <p className="text-ink">
        AlphaCall CRM is a research and analytics tool. It does not provide investment, financial, legal or
        tax advice, does not execute trades, and makes no representation that any token, caller or signal
        will be profitable.
      </p>
      <ul>
        <li>Meme-coin and micro-cap digital assets are extremely volatile. Total loss is a common outcome, including through liquidity removal ("rugs"), sell restrictions ("honeypots"), and abandoned projects.</li>
        <li>Scores, tiers and probabilities are statistical summaries of noisy public data. High scores do not guarantee outcomes; low scores do not guarantee failure.</li>
        <li>Social-media signals are adversarial: paid promotion, bots, and coordinated campaigns actively try to defeat detection. Our indicators reduce, but cannot eliminate, this risk.</li>
        <li>Historical performance — including any caller's track record — does not predict future results.</li>
        <li>Data can be delayed, incomplete or wrong. Every screen shows data sources, timestamps and known gaps; treat "unknown" as risk, not safety.</li>
        <li>Paper-trading results exclude real execution frictions beyond those modelled, and typically overstate achievable returns.</li>
        <li>Nothing here identifies any account as a criminal or scammer; risk labels are calibrated indicators ("possible coordination", "elevated risk indicators"), not accusations.</li>
      </ul>
      <p>Never risk funds you cannot afford to lose. Consider consulting a licensed adviser before making investment decisions.</p>
    </LegalPage>
  );
}
