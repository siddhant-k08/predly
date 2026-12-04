"use client";

import { SOURCE_KALSHI, SOURCE_NAMES } from "@solpred/sdk";
import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { StatusBadge } from "@/components/market-card";
import { PriceChart } from "@/components/price-chart";
import { TradePanel } from "@/components/trade-panel";
import { Card, CardHeader, EmptyState, ErrorState, focusRing, Skeleton, Stat, StatStrip } from "@/components/ui";
import { explorerTx } from "@/lib/api";
import { amount, cents, cn, COLLATERAL, countdown, dateTime, money, shortAddress, timeAgo } from "@/lib/format";
import { phaseLabel } from "@/lib/phase";
import { useMarket, useNow, usePool, usePriceHistory, useServiceConfig, useSignedPrices, useTrades } from "@/lib/hooks";
import type { MarketDto, OutcomeMarkDto } from "@/lib/types";

const EVENT_LABEL: Record<string, string> = {
  PositionOpened: "Opened",
  PositionDeleveraged: "Cut to 1x",
  PositionClosed: "Closed",
  PositionLiquidated: "Liquidated",
  PositionSettled: "Settled",
  MarginAdded: "Margin added",
};

const th = "eyebrow px-4 py-2.5 font-medium";
const td = "px-4 py-2.5";

function BackLink() {
  return (
    <Link
      href="/market"
      className={cn("inline-flex h-8 items-center gap-1.5 rounded-sm text-xs text-muted-foreground transition-colors duration-150 ease-out-quart hover:text-foreground", focusRing)}
    >
      <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> All markets
    </Link>
  );
}

function sideHint(s: OutcomeMarkDto | null | undefined): string | undefined {
  if (!s) return undefined;
  const parts = [s.spread != null ? `spread ${(s.spread * 100).toFixed(1)}¢` : null, `depth $${s.bidDepthUsd.toLocaleString()}`];
  return parts.filter(Boolean).join(" · ");
}

function Timing({ m, now }: { m: MarketDto; now: number }) {
  if (m.paused && (m.status === "Active" || m.status === "ReduceOnly")) {
    return <Stat label="Paused, closes" value={countdown(m.closeTs, now)} hint={dateTime(m.closeTs)} />;
  }
  if (m.status === "Active" && Number(m.reduceOnlyTs) > now) {
    return <Stat label="New positions close" value={countdown(m.reduceOnlyTs, now)} hint={dateTime(m.reduceOnlyTs)} />;
  }
  if (m.status === "Active" || m.status === "ReduceOnly") {
    return <Stat label="Reduce-only, closes" value={countdown(m.closeTs, now)} hint={dateTime(m.closeTs)} />;
  }
  return <Stat label="Closed" value={phaseLabel(m.status)} hint={dateTime(m.closeTs)} />;
}

export default function MarketPage() {
  const { address } = useParams<{ address: string }>();
  const side = useSearchParams().get("side") === "no" ? 1 : 0;
  const { data: m, isLoading, error, refetch } = useMarket(address);
  const pricesShown = m !== undefined && !m.paused;
  const { data: history } = usePriceHistory(pricesShown ? address : undefined);
  const { data: trades, isLoading: tradesLoading } = useTrades(address);
  const { data: signed } = useSignedPrices(pricesShown ? address : undefined);
  const { data: pool } = usePool();
  const { data: cfg } = useServiceConfig();
  const now = useNow();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-16" />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Skeleton className="h-72" />
          <Skeleton className="h-[32rem]" />
        </div>
      </div>
    );
  }
  if (error || !m) {
    return (
      <div className="space-y-4">
        <BackLink />
        <ErrorState title="Couldn't load this market" error={error} onRetry={() => refetch()} />
      </div>
    );
  }

  const source = SOURCE_NAMES[m.source] ?? "the source";
  const cap = pool && cfg ? (pool.lpAssets * BigInt(cfg.params.marketCapBps)) / 10_000n : null;
  const capUsed = cap && cap > 0n ? Number((BigInt(m.reserved) * 10_000n) / cap) / 100 : null;
  const signedRows = (signed ?? []).filter((r) => r.price).slice(0, 12);

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <BackLink />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <StatusBadge m={m} params={cfg?.params} />
          <span className="font-mono text-xs text-subtle">
            {source} · {m.sourceId}
          </span>
        </div>
        <h1 className="max-w-3xl text-2xl font-semibold tracking-tight">{m.title}</h1>
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">
          {m.yesLabel && (
            <p className="text-muted-foreground">
              YES if <span className="text-foreground">{m.yesLabel}</span>
            </p>
          )}
          {m.url?.startsWith("https://") && (
            <a href={m.url} target="_blank" rel="noreferrer" className={cn("link inline-flex items-center gap-1 rounded-sm text-xs", focusRing)}>
              View on {source} <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          )}
          {m.apiUrl?.startsWith("https://") && (
            <a href={m.apiUrl} target="_blank" rel="noreferrer" className={cn("link inline-flex items-center gap-1 rounded-sm text-xs", focusRing)}>
              Raw order book <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          )}
        </div>
      </div>

      <StatStrip>
        <Stat label="Yes" value={<span className="text-yes">{cents(m.yes?.mark)}</span>} hint={m.paused ? "Trading paused" : sideHint(m.yes)} />
        <Stat label="No" value={<span className="text-no">{cents(m.no?.mark)}</span>} hint={m.paused ? "Trading paused" : sideHint(m.no)} />
        <Timing m={m} now={now} />
        <Stat label="Open interest" value={amount(m.openInterest, 0)} hint={`${COLLATERAL} · ${m.openPositions} open positions`} />
        <Stat label="Exposure cap used" value={capUsed === null ? "—" : `${capUsed.toFixed(1)}%`} hint={cap ? `of ${money(cap, 0)} max payout` : undefined} />
      </StatStrip>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_auto_1fr]">
        <Card className="min-w-0 lg:col-start-1">
          <CardHeader
            title="Price"
            subtitle={`Mark: the average price to sell $${cfg?.markNotionalUsd ?? 500} into ${source}'s bids, smoothed and saved every 15 s.${m.source === SOURCE_KALSHI ? " Points from up to 12 hours before tracking began are Kalshi's 1-minute best bids." : ""}`}
          />
          <div className="p-4">
            {m.paused ? (
              <p role="status" className="border-l-2 border-warning bg-warning-soft px-3 py-2 text-sm">
                {m.paused}
              </p>
            ) : (
              <PriceChart points={history ?? []} />
            )}
          </div>
        </Card>

        <Card className="h-fit lg:sticky lg:top-20 lg:col-start-2 lg:row-span-3 lg:row-start-1">
          <CardHeader title="Trade" subtitle="Against the LP pool, at the live mark" />
          <TradePanel market={m} initialOutcome={side} />
        </Card>

        <Card className="min-w-0 lg:col-start-1">
          <CardHeader title="Recent trades" />
          {tradesLoading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-8" />
              ))}
            </div>
          ) : !trades || trades.length === 0 ? (
            <EmptyState title="No trades yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className={cn(th, "text-left")}>Event</th>
                    <th scope="col" className={cn(th, "hidden text-left sm:table-cell")}>Trader</th>
                    <th scope="col" className={cn(th, "text-right")}>Price</th>
                    <th scope="col" className={cn(th, "text-right")}>
                      Size<span className="block normal-case tracking-normal">{COLLATERAL}</span>
                    </th>
                    <th scope="col" className={cn(th, "text-right")}>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {trades.map((t) => {
                    const d = t.data;
                    const outcome = Number(d.outcome);
                    const p = (d.entryPrice ?? d.exitPrice ?? d.markPrice) as string | undefined;
                    const shownPrice = t.name === "PositionClosed" ? (d.exitPrice as string) : t.name === "PositionLiquidated" ? (d.markPrice as string) : p;
                    return (
                      <tr key={`${t.signature}-${t.name}-${t.position}`} className="border-b border-border last:border-0">
                        <td className={td}>
                          <a href={explorerTx(t.signature)} target="_blank" rel="noreferrer" className={cn("rounded-sm hover:underline", focusRing)}>
                            {!Number.isNaN(outcome) && (
                              <span className={cn("mr-2 font-mono text-xs font-semibold", outcome === 0 ? "text-yes" : "text-no")}>{outcome === 0 ? "YES" : "NO"}</span>
                            )}
                            {t.name === "PositionLiquidated" && d.full === false ? "Partly liquidated" : (EVENT_LABEL[t.name] ?? t.name)}
                          </a>
                        </td>
                        <td className={cn(td, "hidden font-mono text-xs tabular-nums text-muted-foreground sm:table-cell")}>{t.owner ? shortAddress(t.owner) : "—"}</td>
                        <td className={cn(td, "text-right font-mono tabular-nums")}>{shownPrice ? cents(shownPrice) : "—"}</td>
                        <td className={cn(td, "whitespace-nowrap text-right font-mono tabular-nums")}>
                          {d.notional ? amount(d.notional as string, 0) : d.shares ? `${(Number(d.shares) / 1e6).toFixed(0)} sh` : "—"}
                        </td>
                        <td className={cn(td, "whitespace-nowrap text-right text-xs text-muted-foreground")}>{timeAgo(t.time)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="min-w-0 lg:col-start-1">
          <CardHeader title="Signed quotes" subtitle={`Each price the price key signed for a trade here, next to ${source}'s book at that moment`} />
          {m.paused ? (
            <EmptyState title="Withheld while trading is paused" body="Signed quotes include the source book behind each price." />
          ) : signedRows.length === 0 ? (
            <EmptyState title="No signed quotes yet" body={`Each open or close adds its quote and the ${source} book behind it.`} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className={cn(th, "text-left")}>Action</th>
                    <th scope="col" className={cn(th, "text-right")}>Signed</th>
                    <th scope="col" className={cn(th, "hidden text-right sm:table-cell")}>Bid / ask</th>
                    <th scope="col" className={cn(th, "hidden text-right sm:table-cell")}>Bid depth</th>
                    <th scope="col" className={cn(th, "text-right")}>When</th>
                  </tr>
                </thead>
                <tbody>
                  {signedRows.map((r) => (
                    <tr key={r.signature} className="border-b border-border last:border-0">
                      <td className={td}>
                        <a href={explorerTx(r.signature)} target="_blank" rel="noreferrer" className={cn("rounded-sm hover:underline", focusRing)}>
                          <span className={cn("mr-2 font-mono text-xs font-semibold", r.outcome === 0 ? "text-yes" : "text-no")}>{r.outcome === 0 ? "YES" : "NO"}</span>
                          {r.kind === "open" ? "Open" : "Close"}
                        </a>
                      </td>
                      <td className={cn(td, "text-right font-mono tabular-nums")}>{cents(r.price!)}</td>
                      <td className={cn(td, "hidden whitespace-nowrap text-right font-mono tabular-nums text-muted-foreground sm:table-cell")}>
                        {r.sourceBook ? `${cents(r.sourceBook.bestBid)} / ${cents(r.sourceBook.bestAsk)}` : "—"}
                      </td>
                      <td className={cn(td, "hidden text-right font-mono tabular-nums text-muted-foreground sm:table-cell")}>
                        {r.sourceBook ? `$${r.sourceBook.bidDepthUsd.toLocaleString()}` : "—"}
                      </td>
                      <td className={cn(td, "whitespace-nowrap text-right text-xs text-muted-foreground")}>{timeAgo(Math.floor(r.at / 1000))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
