import { ArrowDown, ArrowRight, Database, Layers, Network, Radio } from "lucide-react";

type Step = readonly [component: string, detail: string];

function Flow({ steps, label }: { steps: readonly Step[]; label: string }) {
  return <ol className="arch-flow" aria-label={label}>
    {steps.map(([component, detail], i) => <li key={component}>
      <strong>{component}</strong><span>{detail}</span>
      {i < steps.length - 1 && <span className="arch-arrow" aria-hidden="true"><ArrowRight size={16} /><ArrowDown size={16} /></span>}
    </li>)}
  </ol>;
}

export function ArchitectureDiagram() {
  return <section id="system-map" className="arch-map" aria-labelledby="system-map-title">
    <h2 id="system-map-title">System map</h2>
    <div className="arch-sheet">
      <div className="arch-band">
        <h3><Radio /> Quote and signature</h3>
        <Flow label="Quote delivery" steps={[
          ["Kalshi", "Order books and market data"],
          ["Price service", "Guarded mark, size-aware quote and price signature"],
          ["Web app & wallet", "Review and sign the transaction"],
        ]} />
        <Flow label="Signed transaction submission" steps={[
          ["Price service", "Validate the signed transaction and co-sign as fee sponsor"],
          ["Solana RPC", "Broadcast and confirm the transaction"],
          ["Vault program", "Verify signatures and limits, then update accounts"],
        ]} />
      </div>
      <div className="arch-band">
        <h3><Network /> Market operations</h3>
        <div className="arch-workers">
          <p><strong>Market sync</strong><span>Kalshi listings → create eligible markets</span></p>
          <p><strong>Liquidator</strong><span>Marks + on-chain positions → risk snapshots, liquidation or reduction</span></p>
          <p><strong>Relayer</strong><span>Source status + result → closing snapshot, resolution and settlement</span></p>
        </div>
        <p className="arch-connector"><ArrowDown size={14} /> Operator-signed transactions via Solana RPC</p>
        <div className="arch-vault"><strong>Solana vault program</strong><span>Config · Markets & risk snapshots · Trader state & positions · LP pool & shares · Collateral & insurance vaults · Faucet claims</span></div>
      </div>
      <div className="arch-band">
        <h3><Database /> Reads and recovery</h3>
        <Flow label="Confirmed history" steps={[
          ["Vault events", "Confirmed transaction logs via RPC"],
          ["Indexer", "Replay events into SQLite or PostgreSQL"],
          ["Web app", "Read portfolio history through the indexer API"],
        ]} />
        <p className="arch-note">The app reads current balances and positions from RPC. The price service stores price history and a submission journal for pending transactions.</p>
      </div>
      <div className="arch-foot"><Layers size={16} /><p><strong>Supervisor</strong> runs the five backend workers, checks health, and routes public requests to the price service or indexer.</p></div>
    </div>
  </section>;
}
