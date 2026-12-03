import type { ReactNode } from "react";

type Layer = "edge" | "source" | "worker" | "state" | "chain";

const layers: Record<Layer, string> = {
  edge: "Client & gateway", source: "External data", worker: "Backend worker",
  state: "Storage", chain: "Solana devnet",
};

function Node({ x, y, title, detail, layer, width = 180 }: {
  x: number; y: number; title: string; detail: string; layer: Layer; width?: number;
}) {
  return <g className={`map-node map-${layer}`} transform={`translate(${x} ${y})`}>
    <rect width={width} height="48" rx="6" />
    <text x={width / 2} y="21" className="map-name">{title}</text>
    <text x={width / 2} y="37" className="map-detail">{detail}</text>
  </g>;
}

function Wire({ d, children, x, y, both }: {
  d: string; children?: ReactNode; x?: number; y?: number; both?: boolean;
}) {
  return <g className="map-wire">
    <path d={d} markerEnd="url(#map-arrow)" markerStart={both ? "url(#map-arrow)" : undefined} />
    {children && <text x={x} y={y}>{children}</text>}
  </g>;
}

export function ArchitectureDiagram() {
  return <section id="system-map" aria-labelledby="system-map-title">
    <h2 id="system-map-title">System diagram</h2>
    <figure className="system-figure">
      <div className="map-scroll" tabIndex={0} role="region" aria-label="System diagram, scroll horizontally on small screens">
        <svg viewBox="0 0 732 566" className="system-svg" role="img" aria-labelledby="map-title map-desc">
          <title id="map-title">Leverage Markets system architecture</title>
          <desc id="map-desc">The web app signs with the wallet and reaches the price service or indexer through the supervisor. Kalshi supplies books, listings and results. Market sync, the price service, liquidator and relayer send transactions through Solana RPC to the vault. The indexer reads confirmed events through RPC and stores the history in SQLite or PostgreSQL. The app reads balances and positions directly from RPC.</desc>
          <defs>
            <marker id="map-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0 0 L8 4 L0 8 Z" fill="var(--map-wire)" />
            </marker>
          </defs>

          <Wire d="M366 68 V106" both x={412} y={91}>HTTPS</Wire>
          <Wire d="M366 154 V204" both x={424} y={184}>quotes / submit</Wire>
          <Wire d="M456 130 H526" both />
          <Wire d="M616 154 V204" x={649} y={184}>events</Wire>
          <Wire d="M296 204 V177 H116 V154" />
          <Wire d="M206 228 H276" x={241} y={219}>books</Wire>
          <Wire d="M116 252 V276 H78 V307" x={75} y={269}>listings</Wire>
          <Wire d="M116 276 H235 V331 H276" x={173} y={269}>results</Wire>
          <Wire d="M406 252 V280 H616 V307" x={520} y={273}>marks</Wire>
          <Wire d="M276 244 H256 V388 H276" x={211} y={380}>signed trade</Wire>
          <Wire d="M116 355 V403 H276" x={170} y={396}>list market</Wire>
          <Wire d="M366 355 V378" />
          <Wire d="M616 355 V403 H456" x={550} y={396}>risk update</Wire>
          <Wire d="M456 416 H716 V130 H706" />
          <Wire d="M456 44 H726 V430 H440 V426" both x={593} y={36}>balances &amp; positions</Wire>
          <Wire d="M366 426 V465" x={436} y={451}>transactions</Wire>
          <Node x={276} y={20} title="Web app & wallet" detail="Review and sign" layer="edge" />
          <Node x={276} y={106} title="Supervisor / API" detail="Routing and worker health" layer="edge" />
          <Node x={526} y={106} title="Indexer" detail="Confirmed vault events" layer="worker" />
          <Node x={26} y={106} title="Price service storage" detail="Price history · tx journal" layer="state" />
          <Node x={526} y={204} title="History database" detail="SQLite or PostgreSQL" layer="state" />
          <Node x={26} y={204} title="Kalshi" detail="Order books and outcomes" layer="source" />
          <Node x={276} y={204} title="Price service" detail="Quote signer and fee sponsor" layer="worker" />
          <Node x={26} y={307} title="Market sync" detail="Discover and list markets" layer="worker" />
          <Node x={276} y={307} title="Relayer" detail="Close, resolve and settle" layer="worker" />
          <Node x={526} y={307} title="Liquidator" detail="Check margin and reduce risk" layer="worker" />
          <Node x={276} y={378} title="Solana RPC" detail="Account reads and submission" layer="chain" />
          <Node x={26} y={465} width={680} title="Vault program" detail="Validate quotes, enforce margin and reserve payouts" layer="chain" />
          <text className="map-accounts" x="366" y="538">Config · Markets &amp; risk snapshots · Positions · LP pool &amp; shares</text>
          <text className="map-accounts" x="366" y="553">Collateral &amp; insurance vaults · Trader state · Faucet claims</text>
        </svg>
      </div>
      <figcaption>{(Object.entries(layers) as [Layer, string][]).map(([key, label]) =>
        <span key={key}><i aria-hidden="true" className={`map-${key}`} />{label}</span>)}</figcaption>
    </figure>
  </section>;
}
