import { LegalPage } from "@/components/LegalPage";

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="2026-07-12">
      <h2>What we collect</h2>
      <ul>
        <li>Account data: email address, display name, hashed authentication credentials (managed by Supabase Auth).</li>
        <li>Workspace content you create: notes, tags, lists, watchlists, alert rules, investigations, paper trades, journal entries.</li>
        <li>Public social-platform content (e.g. public X posts) captured for analysis under the source platform's terms.</li>
        <li>Operational logs: audit trails of edits and corrections, provider request metadata, error reports.</li>
      </ul>
      <h2>What we do not do</h2>
      <ul>
        <li>We do not sell personal data.</li>
        <li>We do not display content its author has deleted on the source platform; we retain only the fact of deletion for integrity metrics, consistent with platform rules.</li>
        <li>We do not store provider API keys in plaintext; secrets are encrypted and never exposed to the browser.</li>
      </ul>
      <h2>Your controls</h2>
      <ul>
        <li>Export your workspace data from Settings.</li>
        <li>Delete your account from Settings — workspace content you own is removed; audit-log entries required for integrity are retained in anonymised form.</li>
        <li>Contact us (see /contact) for access or deletion requests.</li>
      </ul>
      <h2>Processors</h2>
      <p>Hosting (Vercel), database/auth (Supabase), error monitoring (Sentry, when configured), email delivery (Resend, when configured). Each processes data only to provide the service.</p>
    </LegalPage>
  );
}
