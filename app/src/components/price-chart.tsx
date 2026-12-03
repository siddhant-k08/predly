"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { cents, cn } from "@/lib/format";
import type { PricePoint } from "@/lib/types";

const PAD = { l: 4, r: 48, t: 12, b: 26 };
const MAX_POINTS = 160;
const TICK_STEPS = [0.005, 0.01, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25];
const MIN_SPAN = 0.04;

type Pt = { t: number; yes: number | null; no: number | null };

function resample(points: PricePoint[], max: number): Pt[] {
  const pts = points.filter((p) => p.yes !== null || p.no !== null).sort((a, b) => a.t - b.t);
  if (pts.length <= max) return pts;
  const t0 = pts[0]!.t;
  const span = Math.max(1, pts[pts.length - 1]!.t - t0);
  const out: Pt[] = [{ ...pts[0]! }];
  let bucket = -1;
  for (const p of pts.slice(1)) {
    const b = Math.min(max - 1, Math.floor(((p.t - t0) / span) * max));
    const last = out[out.length - 1]!;
    if (b !== bucket || out.length === 1) {
      out.push({ ...p });
      bucket = b;
    } else {
      last.t = p.t;
      last.yes = p.yes ?? last.yes;
      last.no = p.no ?? last.no;
    }
  }
  return out;
}

function priceScale(vals: number[]) {
  let lo = Math.min(...vals) - 0.01;
  let hi = Math.max(...vals) + 0.01;
  if (hi - lo < MIN_SPAN) {
    const mid = (hi + lo) / 2;
    lo = mid - MIN_SPAN / 2;
    hi = mid + MIN_SPAN / 2;
  }
  const step = TICK_STEPS.find((s) => (Math.min(1, hi) - Math.max(0, lo)) / s <= 5) ?? 0.25;
  lo = Math.max(0, Math.floor(lo / step + 1e-9) * step);
  hi = Math.min(1, Math.ceil(hi / step - 1e-9) * step);
  const ticks: number[] = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 10_000) / 10_000);
  return { lo, hi, ticks, step };
}

function timeLabel(t: number, withDate: boolean): string {
  return new Intl.DateTimeFormat(
    undefined,
    withDate ? { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" } : { hour: "2-digit", minute: "2-digit" },
  ).format(new Date(t));
}

function useWidth(initial = 640): [(el: HTMLDivElement | null) => void, number] {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const w = Math.round(entry?.contentRect.width ?? 0);
      if (w > 0) setWidth(w);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return [setEl, width];
}

function lastValue(pts: Pt[], key: "yes" | "no"): number | null {
  for (let i = pts.length - 1; i >= 0; i--) {
    const v = pts[i]![key];
    if (v !== null) return v;
  }
  return null;
}

function Legend({ tone, value }: { tone: "yes" | "no"; value: number | null }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className={cn("h-0.5 w-3 rounded-full", tone === "yes" ? "bg-yes" : "bg-no")} />
      <span className="text-muted-foreground">{tone === "yes" ? "YES" : "NO"}</span>
      <span className={cn("font-mono tabular-nums", tone === "yes" ? "text-yes" : "text-no")}>{cents(value)}</span>
    </span>
  );
}

export function PriceChart({ points, height = 240 }: { points: PricePoint[]; height?: number }) {
  const [wrap, W] = useWidth();
  const fillId = `${useId().replace(/:/g, "")}-yes-fill`;
  const H = height;
  const [hover, setHover] = useState<number | null>(null);

  const model = useMemo(() => {
    const pts = resample(points, MAX_POINTS);
    if (pts.length < 2) return null;
    const vals = pts.flatMap((p) => [p.yes, p.no]).filter((v): v is number => v !== null);
    if (vals.length === 0) return null;
    const { lo, hi, ticks, step } = priceScale(vals);
    const t0 = pts[0]!.t;
    const t1 = pts[pts.length - 1]!.t;
    const left = PAD.l;
    const right = W - PAD.r;
    const top = PAD.t;
    const bottom = H - PAD.b;
    const x = (t: number) => left + ((t - t0) / Math.max(1, t1 - t0)) * (right - left);
    const y = (v: number) => top + (1 - (v - lo) / Math.max(1e-9, hi - lo)) * (bottom - top);
    const line = (key: "yes" | "no") => {
      let d = "";
      let firstX: number | null = null;
      for (const p of pts) {
        const v = p[key];
        if (v === null) continue;
        const px = x(p.t).toFixed(1);
        const py = y(v).toFixed(1);
        if (firstX === null) {
          d = `M${px},${py}`;
          firstX = x(p.t);
        } else {
          d += `H${px}V${py}`;
        }
      }
      return { d, firstX };
    };
    const yes = line("yes");
    const no = line("no");
    const area = yes.firstX === null ? "" : `${yes.d}V${bottom.toFixed(1)}H${yes.firstX.toFixed(1)}Z`;
    const spanMs = t1 - t0;
    const withDate = spanMs > 20 * 3600 * 1000;
    const timeTicks = [0, 1 / 3, 2 / 3, 1].map((f) => t0 + f * spanMs);
    return {
      pts, x, y, yes: yes.d, no: no.d, area, ticks, step, timeTicks, withDate, top, bottom, left, right,
      lastYes: lastValue(pts, "yes"), lastNo: lastValue(pts, "no"),
    };
  }, [points, W, H]);

  if (!model) {
    return (
      <div ref={wrap} className="grid place-items-center border border-dashed border-border text-center text-xs text-muted-foreground" style={{ height }}>
        <p className="max-w-xs px-4">Price history builds up while the price service runs. Check back in a minute.</p>
      </div>
    );
  }

  const active = hover !== null ? model.pts[hover] : undefined;
  const shownYes = active ? active.yes : model.lastYes;
  const shownNo = active ? active.no : model.lastNo;
  const tickLabel = (v: number) => `${(v * 100).toFixed(model.step < 0.01 ? 1 : 0)}¢`;
  const lastPt = model.pts[model.pts.length - 1]!;

  const onMove = (clientX: number, target: SVGSVGElement) => {
    const rect = target.getBoundingClientRect();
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
    <div ref={wrap} className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
        <span className="font-mono tabular-nums text-subtle">{active ? timeLabel(active.t, true) : "Now"}</span>
        <Legend tone="yes" value={shownYes} />
        <Legend tone="no" value={shownNo} />
      </div>
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        className="block max-w-full touch-none select-none"
        role="img"
        aria-label={`Price chart. YES now ${cents(model.lastYes)}, NO now ${cents(model.lastNo)}.`}
        onPointerMove={(e) => onMove(e.clientX, e.currentTarget)}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--yes)" stopOpacity={0.14} />
            <stop offset="100%" stopColor="var(--yes)" stopOpacity={0} />
          </linearGradient>
        </defs>
        {model.ticks.map((v) => (
          <g key={v}>
            <line
              x1={model.left}
              x2={model.right}
              y1={model.y(v)}
              y2={model.y(v)}
              stroke="var(--border)"
              strokeOpacity={0.8}
              shapeRendering="crispEdges"
            />
            <text x={W - 2} y={model.y(v) + 3.5} textAnchor="end" fontSize="11" fill="var(--subtle)" className="font-mono tabular-nums">
              {tickLabel(v)}
            </text>
          </g>
        ))}
        {model.timeTicks.map((t, i) => (
          <text
            key={t}
            x={model.x(t)}
            y={H - 6}
            fontSize="11"
            fill="var(--subtle)"
            textAnchor={i === 0 ? "start" : i === model.timeTicks.length - 1 ? "end" : "middle"}
            className="font-mono tabular-nums"
          >
            {timeLabel(t, model.withDate)}
          </text>
        ))}
        {model.area && <path d={model.area} fill={`url(#${fillId})`} stroke="none" />}
        <path d={model.no} fill="none" stroke="var(--no)" strokeWidth={1.5} strokeOpacity={0.9} strokeLinejoin="round" strokeLinecap="round" />
        <path d={model.yes} fill="none" stroke="var(--yes)" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" />
        {!active && model.lastNo !== null && (
          <circle cx={model.x(lastPt.t)} cy={model.y(model.lastNo)} r={3} fill="var(--no)" stroke="var(--card)" strokeWidth={2} />
        )}
        {!active && model.lastYes !== null && (
          <circle cx={model.x(lastPt.t)} cy={model.y(model.lastYes)} r={3} fill="var(--yes)" stroke="var(--card)" strokeWidth={2} />
        )}
        {active && (
          <g>
            <line
              x1={model.x(active.t)}
              x2={model.x(active.t)}
              y1={model.top}
              y2={model.bottom}
              stroke="var(--border-strong)"
              strokeDasharray="3 3"
              shapeRendering="crispEdges"
            />
            {active.no !== null && <circle cx={model.x(active.t)} cy={model.y(active.no)} r={3.5} fill="var(--no)" stroke="var(--card)" strokeWidth={2} />}
            {active.yes !== null && <circle cx={model.x(active.t)} cy={model.y(active.yes)} r={3.5} fill="var(--yes)" stroke="var(--card)" strokeWidth={2} />}
          </g>
        )}
      </svg>
    </div>
  );
}
