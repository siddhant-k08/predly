"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/format";

function useInViewOnce<T extends Element>(amount = 0.25) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || seen) return;
    if (typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: amount },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [amount, seen]);
  return [ref, seen] as const;
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(q.matches);
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

export function Reveal({ children, className, delay = 0, as = "div" }: { children: ReactNode; className?: string; delay?: number; as?: "div" | "section" | "li" }) {
  const [ref, seen] = useInViewOnce<HTMLDivElement>(0.15);
  const Tag = as as "div";
  return (
    <Tag ref={ref} data-shown={seen ? "" : undefined} className={cn("reveal", className)} style={{ "--reveal-delay": `${delay}ms` } as CSSProperties}>
      {children}
    </Tag>
  );
}

export function DotTexture({ className }: { className?: string }) {
  return <div aria-hidden className={cn("dot-texture pointer-events-none absolute inset-0", className)} />;
}

export function MonoChip({ children, className, code = false }: { children: ReactNode; className?: string; code?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-md border border-border-strong px-1.5 py-0.5 font-mono text-[0.6875rem] text-muted-foreground", !code && "uppercase tracking-wide", className)}>
      {children}
    </span>
  );
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      const r = node.getBoundingClientRect();
      setSize((s) => (s && Math.round(s.w) === Math.round(r.width) && Math.round(s.h) === Math.round(r.height) ? s : { w: r.width, h: r.height }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export function TrendLine({
  values,
  className,
  tone = "neutral",
  fill = true,
  draw = true,
  flow = false,
}: {
  values: number[];
  className?: string;
  tone?: "neutral" | "yes" | "no";
  fill?: boolean;
  draw?: boolean;
  flow?: boolean;
}) {
  const [seenRef, seen] = useInViewOnce<HTMLDivElement>(0.1);
  const [sizeRef, size] = useSize<HTMLDivElement>();
  const setRefs = useCallback(
    (node: HTMLDivElement | null) => {
      (seenRef as { current: HTMLDivElement | null }).current = node;
      (sizeRef as { current: HTMLDivElement | null }).current = node;
    },
    [seenRef, sizeRef],
  );
  const geo = useMemo(() => {
    if (values.length < 2 || !size || size.w < 2 || size.h < 2) return null;
    const pad = 4;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const pts = values.map((v, i) => [(i / (values.length - 1)) * size.w, pad + (1 - (v - min) / span) * (size.h - pad * 2)] as const);
    const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
    return { line: d, area: `${d} L${size.w} ${size.h} L0 ${size.h} Z`, end: pts[pts.length - 1]! };
  }, [values, size]);
  const stroke = tone === "yes" ? "var(--yes)" : tone === "no" ? "var(--no)" : "var(--foreground)";
  return (
    <div ref={setRefs} className={cn("trend relative", className)} data-shown={seen || !draw ? "" : undefined} aria-hidden>
      {geo && size && (
        <>
          <svg width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`} className="absolute inset-0 overflow-visible">
            {fill && <path d={geo.area} fill={stroke} opacity={0.08} className="trend-area" />}
            <path d={geo.line} fill="none" stroke={stroke} strokeWidth={1.5} strokeLinejoin="round" pathLength={1} className="trend-line" />
            {flow && <path d={geo.line} fill="none" stroke={stroke} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="trend-flow" />}
          </svg>
          <span
            className={cn("trend-dot absolute -translate-x-1/2 -translate-y-1/2 rounded-full", flow ? "live-pulse h-2 w-2" : "h-1.5 w-1.5")}
            style={{ left: geo.end[0], top: geo.end[1], background: stroke }}
          />
        </>
      )}
    </div>
  );
}

export function CountUp({ value, format, duration = 1400, delay = 0 }: { value: number; format: (v: number) => string; duration?: number; delay?: number }) {
  const [ref, seen] = useInViewOnce<HTMLSpanElement>(0.4);
  const reduced = useReducedMotion();
  const live = useRef<HTMLSpanElement>(null);
  const final = format(value);
  useEffect(() => {
    const node = live.current;
    if (!node) return;
    if (reduced || !seen) {
      node.textContent = reduced ? final : format(0);
      return;
    }
    let raf = 0;
    let start = 0;
    const tick = (t: number) => {
      if (!start) start = t + delay;
      const p = Math.min(1, Math.max(0, (t - start) / duration));
      const eased = 1 - Math.pow(1 - p, 4);
      node.textContent = p >= 1 ? final : format(value * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seen, reduced, value, final, format, duration, delay]);
  return (
    <span ref={ref} className="relative inline-grid tabular-nums">
      <span className="sr-only">{final}</span>
      <span aria-hidden className="invisible col-start-1 row-start-1">
        {final}
      </span>
      <span ref={live} aria-hidden className="col-start-1 row-start-1">
        {final}
      </span>
    </span>
  );
}

export function TypedText({ text, className }: { text: string; className?: string }) {
  const reduced = useReducedMotion();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (reduced) return;
    setN(0);
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setN(i);
      if (i >= text.length) window.clearInterval(id);
    }, 28);
    return () => window.clearInterval(id);
  }, [text, reduced]);
  const shown = reduced ? text : text.slice(0, n);
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {shown}
        <span className="caret ml-0.5 inline-block h-[1em] w-px translate-y-[0.15em] bg-foreground/70" />
      </span>
    </span>
  );
}

export function UtcClock() {
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => {
    const fmt = () => new Date().toISOString().slice(11, 19);
    setNow(fmt());
    const id = window.setInterval(() => setNow(fmt()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return <span className="tabular-nums">{now ?? "--:--:--"} UTC</span>;
}
