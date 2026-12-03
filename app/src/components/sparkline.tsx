"use client";

import { dateTime } from "@/lib/format";

export function Sparkline({
  points,
  format,
  label,
  height = 160,
}: {
  points: { t: number; v: number }[];
  format: (v: number) => string;
  label: string;
  height?: number;
}) {
  const W = 640;
  const H = height;
  const pad = { l: 56, r: 12, t: 10, b: 22 };
  if (points.length < 2) {
    return (
      <div className="grid place-items-center border border-dashed border-border px-4 text-center text-xs text-muted-foreground" style={{ height }}>
        Not enough history yet.
      </div>
    );
  }
  let lo = Math.min(...points.map((p) => p.v));
  let hi = Math.max(...points.map((p) => p.v));
  if (hi - lo < 1e-9) {
    lo -= Math.abs(lo) * 0.001 + 1e-6;
    hi += Math.abs(hi) * 0.001 + 1e-6;
  }
  const t0 = points[0]!.t;
  const t1 = points[points.length - 1]!.t;
  const x = (t: number) => pad.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const last = points[points.length - 1]!;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${label}: now ${format(last.v)}`}>
      {[lo, hi].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeDasharray="2 4" />
          <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--muted-foreground)">{format(v)}</text>
        </g>
      ))}
      <text x={pad.l} y={H - 6} fontSize="11" fill="var(--muted-foreground)">{dateTime(t0)}</text>
      <text x={W - pad.r} y={H - 6} textAnchor="end" fontSize="11" fill="var(--muted-foreground)">{dateTime(t1)}</text>
      <path d={d} fill="none" stroke="var(--primary)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <circle cx={x(last.t)} cy={y(last.v)} r="3.5" fill="var(--primary)" />
    </svg>
  );
}
