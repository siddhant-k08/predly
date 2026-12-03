"use client";

import { maxLeverageBpsAt, SOURCE_NAMES } from "@solpred/sdk";
import { Clock } from "lucide-react";
import Link from "next/link";
import { cents, countdown, usd } from "@/lib/format";
import { isResolved, phaseLabel } from "@/lib/phase";
import type { ConfigParamsDto, MarketDto } from "@/lib/types";
import { Badge, Card } from "./ui";

export function StatusBadge({ m, params }: { m: MarketDto; params?: ConfigParamsDto }) {
  if (isResolved(m)) {
    return <Badge tone={m.winningOutcome === 0 ? "yes" : "no"}>{phaseLabel(m.status)} {m.winningOutcome === 0 ? "YES" : "NO"}</Badge>;
  }
  if (m.status === "Voided" || m.status === "Closed") return <Badge tone="warning">{phaseLabel(m.status)}</Badge>;
  if (m.status === "ReduceOnly" || Number(m.reduceOnlyTs) <= Date.now() / 1000) return <Badge tone="warning">Reduce-only</Badge>;
  if (m.stale) return <Badge tone="warning">Prices delayed</Badge>;
  const tradable = m.yes?.openable || m.no?.openable;
  const lev = params ? Math.floor(maxLeverageBpsAt(params, m.closeTs, Date.now() / 1000) / 5_000) / 2 : null;
  return tradable ? <Badge tone="primary">{lev ? `Up to ${lev}x` : "Tradable"}</Badge> : <Badge>Not tradable now</Badge>;
}

function PriceBox({ side, price, label }: { side: "yes" | "no"; price: string | null | undefined; label: string }) {
  return (
    <div className={side === "yes" ? "rounded-md bg-yes-soft px-3 py-2" : "rounded-md bg-no-soft px-3 py-2"}>
      <p className={side === "yes" ? "text-xs font-medium text-yes" : "text-xs font-medium text-no"}>{label}</p>
      <p className="mt-0.5 font-mono text-xl tabular-nums">{cents(price ?? null)}</p>
    </div>
  );
}

export function MarketCard({ m, now, params }: { m: MarketDto; now: number; params?: ConfigParamsDto }) {
  return (
    <Link
      href={`/market/${m.address}`}
      className="group block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Card className="flex h-full flex-col gap-4 p-4 transition-colors duration-150 group-hover:border-primary/50">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{SOURCE_NAMES[m.source] ?? "Source"} · {m.sourceId}</p>
            <h3 className="mt-1 text-base font-medium leading-snug">{m.title}</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">YES = {m.yesLabel}</p>
          </div>
          <StatusBadge m={m} params={params} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <PriceBox side="yes" price={m.yes?.mark} label="YES" />
          <PriceBox side="no" price={m.no?.mark} label="NO" />
        </div>
        <div className="mt-auto flex items-center justify-between text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" aria-hidden />
            <span className="tabular-nums">
              {m.status === "Active"
                ? countdown(m.reduceOnlyTs, now)
                : m.status === "ReduceOnly"
                  ? `Reduce-only · closes in ${countdown(m.closeTs, now)}`
                  : phaseLabel(m.status)}
            </span>
          </span>
          <span className="tabular-nums">Open interest {usd(m.openInterest, 0)}</span>
        </div>
      </Card>
    </Link>
  );
}
