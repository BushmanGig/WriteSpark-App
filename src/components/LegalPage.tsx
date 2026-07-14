import type { ReactNode } from "react";
import { Card, SectionTitle } from "./ui";

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card>
        <SectionTitle right={<span className="text-[11px] text-dim">last updated {updated}</span>}>{title}</SectionTitle>
        <div className="space-y-3 p-5 text-[13px] leading-relaxed text-ink [&_h2]:mt-4 [&_h2]:text-[13px] [&_h2]:font-bold [&_h2]:uppercase [&_h2]:tracking-wide [&_h2]:text-dim [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_li]:text-dim [&_p]:text-dim">
          {children}
        </div>
      </Card>
      <p className="px-1 text-[11px] text-dim">
        AlphaCall CRM provides research and analytics only. Nothing on this platform is financial advice;
        no token is guaranteed to rise; digital-asset trading involves substantial risk of loss.
      </p>
    </div>
  );
}

/** Labels that distinguish information provenance (P0 §17). */
export function ProvenanceLegend() {
  const rows: [string, string][] = [
    ["Source observation", "Raw content captured from a platform (e.g. an X post) with its original timestamp."],
    ["Calculated metric", "Deterministic arithmetic over observations (e.g. hit rates, medians, snapshots)."],
    ["AI-generated classification", "Model output (e.g. call category, sponsorship probability) — always carries a confidence and may be corrected by review."],
    ["Estimated value", "Model-based approximation under stated assumptions (e.g. realistic multiple, slippage)."],
    ["Unknown", "Data we could not obtain. Displayed as unknown — never as zero, never as safe."],
    ["Corrected record", "A value amended by human review; the original and the correction are both retained in the audit trail."],
  ];
  return (
    <ul>
      {rows.map(([k, v]) => (
        <li key={k}>
          <span className="font-semibold text-ink">{k}:</span> {v}
        </li>
      ))}
    </ul>
  );
}
