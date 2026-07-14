import { LegalPage, ProvenanceLegend } from "@/components/LegalPage";

export default function DataSourcesPage() {
  return (
    <LegalPage title="Data sources" updated="2026-07-12">
      <h2>Social data</h2>
      <ul>
        <li>X (Twitter) — official API: recent search and filtered stream. Public posts only; deleted content stops being displayed.</li>
        <li>Telegram / Discord — only channels where an authorised bot has been explicitly added.</li>
      </ul>
      <h2>Market data</h2>
      <ul>
        <li>DexScreener — pair prices, liquidity, volume (primary).</li>
        <li>Birdeye — Solana market and holder data (when configured).</li>
        <li>GeckoTerminal / CoinGecko — fallback market data.</li>
      </ul>
      <h2>Blockchain data</h2>
      <ul>
        <li>Helius (Solana), Alchemy (Ethereum, Base) — on-chain activity and RPC.</li>
        <li>GoPlus — token security checks (honeypot, taxes, authorities, LP status).</li>
        <li>Public block explorers — verification links.</li>
      </ul>
      <p>
        Every important screen displays the provider and timestamp behind its numbers, plus any fields the
        provider could not supply. Provider health, latency and failures are visible at
        Settings → System health. In demo mode all records come from a clearly-labelled seeded dataset.
      </p>
      <h2>How information is labelled</h2>
      <ProvenanceLegend />
    </LegalPage>
  );
}
