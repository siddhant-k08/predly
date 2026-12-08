"use client";

import { maxLeverageBpsAt, SOURCE_NAMES } from "@solpred/sdk";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { amount, cents, cn, COLLATERAL, countdown, money } from "@/lib/format";
import { isResolved, phaseLabel, RESULT_PRICE, sideResult } from "@/lib/phase";
import { closedNote, formatReason, marketReason, steadySide, type Fails, type SideState } from "@/lib/steady";
import { marketParams } from "@/lib/risk";
import type { ConfigParamsDto, MarketDto, OutcomeMarkDto } from "@/lib/types";
import { Badge, Dot, focusRing } from "./ui";

export function maxLeverageNow(m: MarketDto, params: ConfigParamsDto | undefined, now: number): number | null {
  const p = marketParams(params, m);
  if (!p) return null;
  return Math.floor(maxLeverageBpsAt(p, m.closeTs, now) / 5_000) / 2;
}

export function unavailableReason(m: MarketDto, now: number): string | null {
  if (isResolved(m)) return `Resolved ${m.winningOutcome === 0 ? "YES" : "NO"}`;
  const market = marketReason(m, now);
  if (market) return market;
  if (m.yes?.openable || m.no?.openable) return null;
  return formatReason(m, m.yes?.reason ?? m.no?.reason);
}

export function StatusBadge({ m, params }: { m: MarketDto; params?: ConfigParamsDto }) {
  const now = Date.now() / 1000;
  if (isResolved(m)) {
    return (
      <Badge tone={m.winningOutcome === 0 ? "yes" : "no"}>
        {phaseLabel(m.status)} {m.winningOutcome === 0 ? "YES" : "NO"}
      </Badge>
    );
  }
  if (m.status === "Voided" || m.status === "Closed") return <Badge tone="warning">{phaseLabel(m.status)}</Badge>;
  if (m.paused) return <Badge tone="warning">Trading paused</Badge>;
  if (m.status === "ReduceOnly" || Number(m.reduceOnlyTs) <= now) return <Badge tone="warning">Reduce-only</Badge>;
  if (m.stale) return <Badge tone="warning">Price delayed</Badge>;
  if (m.yes?.openable || m.no?.openable) {
    const lev = maxLeverageNow(m, params, now);
    return (
      <Badge tone="primary">
        <Dot tone="yes" />
        Live{lev ? ` · up to ${lev}x` : ""}
      </Badge>
    );
  }
  return (
    <Badge>
      <Dot />
      Not tradable now
    </Badge>
  );
}

function endsIn(m: MarketDto, now: number): string {
  if (m.status === "Active" && Number(m.reduceOnlyTs) > now) return countdown(m.reduceOnlyTs, now);
  if (m.status === "Active" || m.status === "ReduceOnly") return countdown(m.closeTs, now);
  return phaseLabel(m.status);
}

function PriceCell({ m, side, mark }: { m: MarketDto; side: "yes" | "no"; mark: OutcomeMarkDto | null | undefined }) {
  const result = sideResult(m, side === "yes" ? 0 : 1);
  if (result) {
    return (
      <td className="px-3 py-3 text-right align-top">
        <span className={cn("font-mono text-sm tabular-nums", result === "won" ? (side === "yes" ? "text-yes" : "text-no") : "text-subtle")}>
          {RESULT_PRICE[result]}
        </span>
      </td>
    );
  }
  const price = mark?.mark ?? null;
  const live = !!mark?.openable;
  return (
    <td className="px-3 py-3 text-right align-top" title={m.status === "Closed" ? "Last price; trading has ended" : undefined}>
      <span
        className={cn(
          "font-mono text-sm tabular-nums",
          !price && "text-subtle",
          price && live && (side === "yes" ? "text-yes" : "text-no"),
          price && !live && "text-muted-foreground",
        )}
      >
        {price ? cents(price) : "—"}
      </span>
    </td>
  );
}

function MarketRow({ m, now, params }: { m: MarketDto; now: number; params?: ConfigParamsDto }) {
  const reason = unavailableReason(m, now);
  const lev = reason ? null : maxLeverageNow(m, params, now);
  return (
    <tr className="relative border-b border-border transition-colors duration-150 ease-out-quart last:border-0 hover:bg-accent/50">
      <td className="px-4 py-3 align-top">
        <Link
          href={`/market/${m.address}`}
          className={cn(
            "font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring",
            reason ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {m.title}
        </Link>
        <p className="mt-0.5 text-xs text-subtle">
          {m.yesLabel && <span className="text-muted-foreground">YES if {m.yesLabel}</span>}
          {reason && <span className={cn(reason === "Reduce-only" || reason === "Price delayed" ? "text-warning" : undefined)}>{m.yesLabel ? " · " : ""}{reason}</span>}
          <span className="sm:hidden"> · {endsIn(m, now)}</span>
        </p>
      </td>
      <PriceCell m={m} side="yes" mark={m.yes} />
      <PriceCell m={m} side="no" mark={m.no} />
      <td className="hidden px-3 py-3 text-right align-top font-mono tabular-nums md:table-cell">{lev ? `${lev}x` : <span className="text-subtle">—</span>}</td>
      <td className="hidden px-3 py-3 text-right align-top font-mono tabular-nums text-muted-foreground sm:table-cell">{endsIn(m, now)}</td>
      <td className="hidden px-4 py-3 text-right align-top font-mono tabular-nums text-muted-foreground lg:table-cell">{amount(m.openInterest, 0)}</td>
    </tr>
  );
}

export function MarketTable({ markets, now, params, caption }: { markets: MarketDto[]; now: number; params?: ConfigParamsDto; caption: string }) {
  return (
    <div className="overflow-hidden border border-border bg-card">
      <table className="w-full table-fixed text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className="eyebrow px-4 py-2.5 text-left">Market</th>
            <th scope="col" className="eyebrow w-20 px-3 py-2.5 text-right sm:w-24">Yes</th>
            <th scope="col" className="eyebrow w-20 px-3 py-2.5 text-right sm:w-24">No</th>
            <th scope="col" className="eyebrow hidden w-24 px-3 py-2.5 text-right md:table-cell">Max lev.</th>
            <th scope="col" className="eyebrow hidden w-28 px-3 py-2.5 text-right sm:table-cell">Ends in</th>
            <th scope="col" className="eyebrow hidden w-44 px-4 py-2.5 text-right lg:table-cell">
              Open interest<span className="block normal-case tracking-normal">{COLLATERAL}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {markets.map((m) => (
            <MarketRow key={m.address} m={m} now={now} params={params} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SideButton({ m, side, state }: { m: MarketDto; side: "yes" | "no"; state: SideState }) {
  const mark = side === "yes" ? m.yes : m.no;
  const label = side === "yes" ? "YES" : "NO";
  const price = mark?.mark ?? null;
  const body = (
    <>
      <span className="text-xs font-semibold">{label}</span>
      <span className="font-mono text-sm tabular-nums">{price ? cents(price) : "—"}</span>
    </>
  );
  const base = "relative z-10 flex h-11 items-center justify-between rounded-md border px-3 transition-colors duration-150 ease-out-quart";
  if (!state.open) {
    return (
      <div className={cn(base, "border-border text-subtle")} title={`${label} can't be opened: ${state.reason}`}>
        {body}
      </div>
    );
  }
  return (
    <Link
      href={`/market/${m.address}?side=${side}`}
      aria-label={`Trade ${label} on ${m.title} at ${cents(price)}`}
      className={cn(
        base,
        focusRing,
        side === "yes" ? "border-yes/30 text-yes hover:border-yes/70 hover:bg-yes-soft" : "border-no/30 text-no hover:border-no/70 hover:bg-no-soft",
      )}
    >
      {body}
    </Link>
  );
}

export function MarketCard({ m, now, params, fails }: { m: MarketDto; now: number; params?: ConfigParamsDto; fails: Fails }) {
  const lev = maxLeverageNow(m, params, now);
  const yes = steadySide(fails, m, "yes", now);
  const no = steadySide(fails, m, "no", now);
  const note = closedNote(yes, no);
  return (
    <article className="group relative flex min-w-0 flex-col gap-4 border border-border bg-card p-4 transition-colors duration-150 ease-out-quart hover:border-border-strong">
      <div className="flex items-center justify-between gap-3 font-mono text-xs tabular-nums">
        <span className="text-muted-foreground">
          <span className="eyebrow mr-1.5 font-sans">Ends in</span>
          {endsIn(m, now)}
        </span>
        {lev && <span className="rounded-sm border border-border px-1.5 py-0.5 text-foreground">Up to {lev}x</span>}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <h3 className="text-sm font-medium leading-5 line-clamp-2">
          <Link
            href={`/market/${m.address}`}
            className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
          >
            {m.title}
          </Link>
        </h3>
        {m.yesLabel && <p className="truncate text-xs text-muted-foreground">YES if {m.yesLabel}</p>}
      </div>
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <SideButton m={m} side="yes" state={yes} />
          <SideButton m={m} side="no" state={no} />
        </div>
        <p className="min-h-4 truncate text-xs leading-4 text-warning" title={note ?? undefined}>
          {note}
        </p>
      </div>
      <div className="flex items-center justify-between gap-3 text-xs text-subtle">
        <span>
          {SOURCE_NAMES[m.source] ?? "Source"} · Open interest <span className="font-mono tabular-nums text-muted-foreground">{money(m.openInterest, 0)}</span>
        </span>
        <ArrowUpRight className="h-3.5 w-3.5 transition-colors duration-150 ease-out-quart group-hover:text-foreground" aria-hidden />
      </div>
    </article>
  );
}

export function MarketCardGrid({ markets, now, params, fails }: { markets: MarketDto[]; now: number; params?: ConfigParamsDto; fails: Fails }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {markets.map((m) => (
        <MarketCard key={m.address} m={m} now={now} params={params} fails={fails} />
      ))}
    </div>
  );
}
