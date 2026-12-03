"use client";

import { useMemo, useRef, useState } from "react";
import { cents, dateTime } from "@/lib/format";
import type { PricePoint } from "@/lib/types";

const W = 640;
const PAD = { l: 44, r: 12, t: 12, b: 24 };

export function PriceChart({ points, height = 240 }: { points: PricePoint[]; height?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const H = height;

  const model = useMemo(() => {
    const pts = points.filter((p) => p.yes !== null || p.no !== null);
    if (pts.length < 2) return null;
    const vals = pts.flatMap((p) => [p.yes, p.no]).filter((v): v is number => v !== null);
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    if (hi - lo < 0.1) {
      const mid = (hi + lo) / 2;
      lo = mid - 0.05;
      hi = mid + 0.05;
    }
    lo = Math.max(0, lo - 0.02);
    hi = Math.min(1, hi + 0.02);
    const t0 = pts[0]!.t;
    const t1 = pts[pts.length - 1]!.t;
    const x = (t: number) => PAD.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
    const path = (key: "yes" | "no") =>
      pts
        .filter((p) => p[key] !== null)
        .map((p, i) => `${i === 0 ? "M" : "L"}${x(p.t).toFixed(1)},${y(p[key]!).toFixed(1)}`)
        .join(" ");
    const ticks = [lo, (lo + hi) / 2, hi];
    return { pts, x, y, yes: path("yes"), no: path("no"), ticks, t0, t1 };
  }, [points, H]);

  if (!model) {
    return (
      <div className="grid place-items-center border border-dashed border-border text-center text-xs text-muted-foreground" style={{ height }}>
        <p className="max-w-xs px-4">Price history builds up while the price service runs. Check back in a minute.</p>
      </div>
    );
  }

  const last = model.pts[model.pts.length - 1]!;
  const active = hover !== null ? model.pts[hover] : undefined;

  const onMove = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const px = ((clientX - rect.left) / rect.width) * W;
    let best = 0;
    let bestD = Infinity;
    model.pts.forEach((p, i) => {
      const d = Math.abs(model.x(p.t) - px);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    setHover(best);
  };

  return (
    <div className="relative">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-none select-none"
        role="img"
        aria-label={`Price chart. YES now ${cents(last.yes)}, NO now ${cents(last.no)}.`}
        onPointerMove={(e) => onMove(e.clientX)}
        onPointerLeave={() => setHover(null)}
      >
        {model.ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={model.y(v)} y2={model.y(v)} stroke="var(--border)" strokeDasharray="2 4" />
            <text x={PAD.l - 8} y={model.y(v) + 4} textAnchor="end" fontSize="11" fill="var(--muted-foreground)" className="tabular-nums">
              {Math.round(v * 100)}¢
            </text>
          </g>
        ))}
        <text x={PAD.l} y={H - 6} fontSize="11" fill="var(--muted-foreground)">{dateTime(model.t0 / 1000)}</text>
        <text x={W - PAD.r} y={H - 6} fontSize="11" textAnchor="end" fill="var(--muted-foreground)">{dateTime(model.t1 / 1000)}</text>
        <path d={model.no} fill="none" stroke="var(--no)" strokeWidth="1.75" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
        <path d={model.yes} fill="none" stroke="var(--yes)" strokeWidth="2.25" vectorEffect="non-scaling-stroke" />
        {active && (
          <g>
            <line x1={model.x(active.t)} x2={model.x(active.t)} y1={PAD.t} y2={H - PAD.b} stroke="var(--muted-foreground)" strokeWidth="1" />
            {active.yes !== null && <circle cx={model.x(active.t)} cy={model.y(active.yes)} r="4" fill="var(--yes)" />}
            {active.no !== null && <circle cx={model.x(active.t)} cy={model.y(active.no)} r="4" fill="var(--no)" />}
          </g>
        )}
      </svg>
      <div className="pointer-events-none absolute right-2 top-2 rounded-sm border border-border-strong bg-background/90 px-2 py-1 text-xs">
        <p className="text-muted-foreground">{active ? dateTime(active.t / 1000) : "Now"}</p>
        <p className="font-mono tabular-nums">
          <span className="text-yes">YES {cents((active ?? last).yes)}</span>
          <span className="mx-1 text-muted-foreground">·</span>
          <span className="text-no">NO {cents((active ?? last).no)}</span>
        </p>
      </div>
    </div>
  );
}
