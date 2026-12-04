const PHASES = [
  { title: "Active", detail: "New positions open" },
  { title: "Reduce-only", detail: "Reduce exposure" },
  { title: "Closed", detail: "Trading ends" },
  { title: "Settling", detail: "Result recorded" },
  { title: "Settled", detail: "Every position paid" },
];
const TRIGGERS = ["reduce-only time", "Kalshi closes", "Kalshi result", "last payout"];
const W = 128;
const STEP = 146;
const Y = 24;

function Box({ x, y, title, detail, tone }: { x: number; y: number; title: string; detail: string; tone: string }) {
  return <g className={`map-node ${tone}`} transform={`translate(${x} ${y})`}>
    <rect width={W} height="56" rx="6" />
    <text x={W / 2} y="24" className="map-name">{title}</text>
    <text x={W / 2} y="42" className="map-detail">{detail}</text>
  </g>;
}

export function LifecycleFigure() {
  const x = (i: number) => 6 + i * STEP;
  return <figure className="system-figure">
    <div className="map-scroll" tabIndex={0} role="region" aria-label="Market lifecycle, scroll horizontally on small screens">
      <svg viewBox="0 0 732 196" className="system-svg" role="img" aria-labelledby="life-title life-desc">
        <title id="life-title">Market lifecycle</title>
        <desc id="life-desc">A market is Active and takes new positions until its reduce-only time. In reduce-only it takes no new positions and leveraged positions are cut to 1×. Trading ends at Closed. If at-risk positions remain, the relayer attempts to freeze a closing snapshot. When Kalshi's result is recorded it is Settling, and once the last position is paid out it is Settled. A void result instead makes it Voided, and every position is refunded.</desc>
        <defs>
          <marker id="life-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0 0 L8 4 L0 8 Z" fill="var(--map-wire)" />
          </marker>
        </defs>
        {TRIGGERS.map((t, i) => <g key={t} className="map-wire">
          <path d={`M${x(i) + W} ${Y + 28} H${x(i + 1) - 1}`} markerEnd="url(#life-arrow)" />
          <text x={x(i) + W + (STEP - W) / 2} y={Y + 76}>{t}</text>
        </g>)}
        <g className="map-wire">
          <path d={`M${x(2) + W / 2} ${Y + 56} V${Y + 136} H${x(3) - 1}`} markerEnd="url(#life-arrow)" />
          <text x={x(2) + W / 2 + 8} y={Y + 128} style={{ textAnchor: "start" }}>void result</text>
        </g>
        {PHASES.map((ph, i) => <Box key={ph.title} x={x(i)} y={Y} title={ph.title} detail={ph.detail} tone="map-edge" />)}
        <Box x={x(3)} y={Y + 108} title="Voided" detail="Positions refunded" tone="map-source" />
      </svg>
    </div>
  </figure>;
}
