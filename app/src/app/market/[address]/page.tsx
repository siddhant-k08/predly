"use client";

import { SOURCE_NAMES } from "@solpred/sdk";
import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { StatusBadge } from "@/components/market-card";
import { PriceChart } from "@/components/price-chart";
import { TradePanel } from "@/components/trade-panel";
import { Card, CardHeader, EmptyState, ErrorState, Skeleton, Stat } from "@/components/ui";
import { explorerTx } from "@/lib/api";
import { cents, countdown, dateTime, shortAddress, timeAgo, usd } from "@/lib/format";
import { phaseLabel } from "@/lib/phase";
import { useMarket, useNow, usePool, usePriceHistory, useServiceConfig, useSignedPrices, useTrades } from "@/lib/hooks";

const EVENT_LABEL: Record<string, string> = {
  PositionOpened: "Opened",
  PositionDeleveraged: "Cut to 1x",
  PositionClosed: "Closed",
  PositionLiquidated: "Liquidated",
  PositionSettled: "Settled",
  MarginAdded: "Margin added",
};

export default function MarketPage() {
  const { address } = useParams<{ address: string }>();
  const { data: m, isLoading, error, refetch } = useMarket(address);
  const { data: history } = usePriceHistory(address);
  const { data: trades, isLoading: tradesLoading } = useTrades(address);
  const { data: signed } = useSignedPrices(address);
  const { data: pool } = usePool();
  const { data: cfg } = useServiceConfig();
  const now = useNow();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-2/3" />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Skeleton className="h-72" />
          <Skeleton className="h-[32rem]" />
        </div>
      </div>
    );
  }
  if (error || !m) {
    return (
      <div className="space-y-4">
        <Link href="/" className="inline-flex h-10 items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" aria-hidden /> All markets
        </Link>
        <ErrorState title="Couldn't load this market" error={error} onRetry={() => refetch()} />
      </div>
    );
  }

  const cap = pool && cfg ? (pool.lpAssets * BigInt(cfg.params.marketCapBps)) / 10_000n : null;
  const capUsed = cap && cap > 0n ? Number((BigInt(m.reserved) * 10_000n) / cap) / 100 : null;

  return (
    <div className="space-y-6">
      <Link href="/" className="inline-flex h-10 items-center gap-2 rounded-md text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ArrowLeft className="h-4 w-4" aria-hidden /> All markets
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <p className="text-xs text-muted-foreground">{SOURCE_NAMES[m.source] ?? "Source"} · {m.sourceId}</p>
          <h1 className="text-3xl font-semibold tracking-tight">{m.title}</h1>
          <p className="text-sm text-muted-foreground">YES = {m.yesLabel}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <StatusBadge m={m} params={cfg?.params} />
          <p className="text-xs text-muted-foreground">
            {m.status === "Active" ? (
              <>New positions close {dateTime(m.reduceOnlyTs)} · <span className="tabular-nums">{countdown(m.reduceOnlyTs, now)}</span></>
            ) : m.status === "ReduceOnly" ? (
              <>Reduce-only until it closes {dateTime(m.closeTs)} · <span className="tabular-nums">{countdown(m.closeTs, now)}</span></>
            ) : (
              <>Closed {dateTime(m.closeTs)} · {phaseLabel(m.status)}</>
            )}
          </p>
          {m.url?.startsWith("https://") && (
            <a href={m.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
              View this market on {SOURCE_NAMES[m.source]} <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          )}
          {m.apiUrl?.startsWith("https://") && (
            <a href={m.apiUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
              Raw {SOURCE_NAMES[m.source]} order book (compare the mark) <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          )}
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_auto_auto_1fr]">
          <Card className="min-w-0 lg:col-start-1">
            <CardHeader
              title="Price"
              subtitle={`Live: the mark, the average price for selling $${cfg?.markNotionalUsd ?? 500} into ${SOURCE_NAMES[m.source] ?? "the source"}'s bids, smoothed over the last few seconds and limited in how fast it moves. Earlier: ${SOURCE_NAMES[m.source] ?? "source"} best bids (1-minute history).`}
            />
            <div className="p-4">
              <PriceChart points={history ?? []} />
            </div>
          </Card>

          <Card className="h-fit lg:sticky lg:top-20 lg:col-start-2 lg:row-span-4 lg:row-start-1">
            <CardHeader title="Trade" subtitle="You trade against the LP pool at the live source price." />
            <TradePanel market={m} />
          </Card>

          <Card className="grid min-w-0 grid-cols-2 gap-4 p-4 sm:grid-cols-4 lg:col-start-1">
            <Stat label="YES mark" value={cents(m.yes?.mark)} hint={m.yes?.spread != null ? `spread ${(m.yes.spread * 100).toFixed(1)}¢` : undefined} />
            <Stat label="NO mark" value={cents(m.no?.mark)} hint={m.no ? `depth $${m.no.bidDepthUsd.toLocaleString()}` : undefined} />
            <Stat label="Open interest" value={usd(m.openInterest, 0)} hint={`${m.openPositions} positions`} />
            <Stat label="Exposure cap used" value={capUsed === null ? "—" : `${capUsed.toFixed(1)}%`} hint={cap ? `of ${usd(cap, 0)} max payout` : undefined} />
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
              <EmptyState title="No trades yet" body="Be the first to open a position on this market." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground">
                    <tr className="border-b border-border">
                      <th scope="col" className="px-4 py-2 text-left font-normal">Event</th>
                      <th scope="col" className="hidden px-4 py-2 text-left font-normal sm:table-cell">Trader</th>
                      <th scope="col" className="px-4 py-2 text-right font-normal">Price</th>
                      <th scope="col" className="px-4 py-2 text-right font-normal">Size</th>
                      <th scope="col" className="px-4 py-2 text-right font-normal">Time</th>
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
                          <td className="px-4 py-2">
                            <a href={explorerTx(t.signature)} target="_blank" rel="noreferrer" className="hover:underline">
                              {t.name === "PositionLiquidated" && d.full === false ? "Partly liquidated" : (EVENT_LABEL[t.name] ?? t.name)}{" "}
                              {!Number.isNaN(outcome) && <span className={outcome === 0 ? "text-yes" : "text-no"}>{outcome === 0 ? "YES" : "NO"}</span>}
                            </a>
                          </td>
                          <td className="hidden px-4 py-2 font-mono text-xs tabular-nums sm:table-cell">{t.owner ? shortAddress(t.owner) : "—"}</td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums">{shownPrice ? cents(shownPrice) : "—"}</td>
                          <td className="whitespace-nowrap px-4 py-2 text-right font-mono tabular-nums">{d.notional ? usd(d.notional as string, 0) : d.shares ? `${(Number(d.shares) / 1e6).toFixed(0)} sh` : "—"}</td>
                          <td className="whitespace-nowrap px-4 py-2 text-right text-xs text-muted-foreground">{timeAgo(t.time)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="min-w-0 lg:col-start-1">
            <CardHeader
              title="Signed prices"
              subtitle={`Every price the operator co-signed on this market, next to ${SOURCE_NAMES[m.source] ?? "the source"}'s book when it was signed.`}
            />
            {!signed || signed.filter((r) => r.price).length === 0 ? (
              <EmptyState title="No signed prices yet" body="Each open or close here adds the price the operator signed and the source book behind it." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground">
                    <tr className="border-b border-border">
                      <th scope="col" className="px-4 py-2 text-left font-normal">Action</th>
                      <th scope="col" className="px-4 py-2 text-right font-normal">Signed price</th>
                      <th scope="col" className="hidden px-4 py-2 text-right font-normal sm:table-cell">Source bid / ask</th>
                      <th scope="col" className="hidden px-4 py-2 text-right font-normal sm:table-cell">Bid depth</th>
                      <th scope="col" className="px-4 py-2 text-right font-normal">When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {signed.filter((r) => r.price).slice(0, 12).map((r) => (
                      <tr key={r.signature} className="border-b border-border last:border-0">
                        <td className="px-4 py-2">
                          <a href={explorerTx(r.signature)} target="_blank" rel="noreferrer" className="hover:underline">
                            {r.kind === "open" ? "Open" : "Close"}{" "}
                            <span className={r.outcome === 0 ? "text-yes" : "text-no"}>{r.outcome === 0 ? "YES" : "NO"}</span>
                          </a>
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">{cents(r.price!)}</td>
                        <td className="hidden whitespace-nowrap px-4 py-2 text-right font-mono tabular-nums sm:table-cell">
                          {r.sourceBook ? `${cents(r.sourceBook.bestBid)} / ${cents(r.sourceBook.bestAsk)}` : "—"}
                        </td>
                        <td className="hidden px-4 py-2 text-right font-mono tabular-nums sm:table-cell">
                          {r.sourceBook ? `$${r.sourceBook.bidDepthUsd.toLocaleString()}` : "—"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2 text-right text-xs text-muted-foreground">{timeAgo(Math.floor(r.at / 1000))}</td>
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
