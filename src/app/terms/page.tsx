import { LegalPage } from "@/components/LegalPage";

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service" updated="2026-07-12">
      <h2>The service</h2>
      <p>
        AlphaCall CRM provides research analytics over public crypto-social data. It is provided "as is",
        without warranty of accuracy, availability or fitness for any purpose.
      </p>
      <h2>Acceptable use</h2>
      <ul>
        <li>Do not use the platform to harass, defame or dox any person or account.</li>
        <li>Do not present AlphaCall risk indicators as findings of fact or accusations of crime.</li>
        <li>Do not resell, scrape or redistribute platform data in violation of upstream provider terms (including the X API display and storage rules).</li>
        <li>Do not attempt to access another workspace's data or probe the service's security.</li>
      </ul>
      <h2>No advice, no execution</h2>
      <p>
        Nothing on the platform constitutes investment advice or an offer to buy or sell any asset. The
        platform does not execute trades. You are solely responsible for your decisions.
      </p>
      <h2>Liability</h2>
      <p>
        To the maximum extent permitted by law, our liability is limited to the fees you paid in the twelve
        months preceding a claim. We are not liable for trading losses, data errors or third-party outages.
      </p>
      <h2>Changes</h2>
      <p>We may update these terms; material changes are announced in-app with 14 days' notice.</p>
    </LegalPage>
  );
}
