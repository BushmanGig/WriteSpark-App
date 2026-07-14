import { LegalPage } from "@/components/LegalPage";

export default function ContactPage() {
  return (
    <LegalPage title="Contact" updated="2026-07-12">
      <ul>
        <li>Support &amp; questions: open an issue on the GitHub repository (BushmanGig/AlphaCall-CRM).</li>
        <li>Privacy requests (access / deletion): via the repository, marked "privacy".</li>
        <li>Corrections: if you believe a record about your account or token is wrong, request a manual review — corrections are audited and the original record is preserved alongside the amendment.</li>
        <li>Security reports: please disclose responsibly via a private repository security advisory.</li>
      </ul>
    </LegalPage>
  );
}
