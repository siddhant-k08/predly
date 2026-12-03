"use client";

import { vaultMath } from "@solpred/sdk";
import { Briefcase, Flame, History } from "lucide-react";
import Link from "next/link";
import { PositionCard } from "@/components/positions";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Skeleton, Stat } from "@/components/ui";
import { useWallet } from "@/components/wallet";
import { explorerTx } from "@/lib/api";
import { cents, dateTime, signedUsd, usd } from "@/lib/format";
import { useMarkets, useNow, usePositionHistory, usePositions, useServiceConfig, useUsdcBalance } from "@/lib/hooks";
import type { PositionHistoryDto } from "@/lib/types";

const STATUS_TONE: Record<PositionHistoryDto["status"], "yes" | "no" | "warning" | "neutral" | "primary"> = {
  open: "primary",
  closed: "neutral",
  won: "yes",
  lost: "no",
  liquidated: "no",
  voided: "warning",
};

export default function PortfolioPage() {
  const { wallet, ready, selectBurner } = useWallet();
  const { data: cfg } = useServiceConfig();
  const { data: markets } = useMarkets();
  const positions = usePositions(wallet?.address);
  const history = usePositionHistory(wallet?.address);
  const { data: balance } = useUsdcBalance(wallet?.address);
  const now = useNow();

  if (!ready) return <Skeleton className="h-40" />;
  if (!wallet) {
    return (
      <Card>
        <EmptyState
          icon={<Briefcase className="h-10 w-10" aria-hidden />}
          title="Connect to see your positions"
          body="A burner wallet is the fastest way to try it: no install and no SOL needed."
          action={
            <Button onClick={() => void selectBurner()}>
              <Flame className="h-4 w-4" aria-hidden /> Use burner wallet
            </Button>
          }
        />
      </Card>
    );
  }

  const params = cfg?.params;
  const byMarket = new Map((markets ?? []).map((m) => [m.address, m]));
  let marginTotal = 0n;
  let pnlTotal = 0n;
  for (const p of positions.data ?? []) {
    marginTotal += p.data.margin;
    const m = byMarket.get(p.data.market);
    const side = p.data.outcome === 0 ? m?.yes : m?.no;
    if (params && side?.mark) pnlTotal += vaultMath.positionHealth(p.data, BigInt(side.mark), BigInt(Math.floor(now)), params).pnl;
  }
  const closed = (history.data ?? []).filter((h) => h.status !== "open");

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Portfolio</h1>
        <Card className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
          <Stat label="Test USDC" value={balance === undefined ? "…" : usd(balance)} hint={<Link href="/faucet" className="text-primary hover:underline">Get more</Link>} />
          <Stat label="Open positions" value={positions.data?.length ?? "…"} />
          <Stat label="Margin at work" value={usd(marginTotal)} />
          <Stat label="Unrealized P&L" value={signedUsd(pnlTotal)} />
        </Card>
      </div>

      <section aria-labelledby="open" className="space-y-3">
        <h2 id="open" className="text-xl font-semibold">Open positions</h2>
        {positions.isLoading && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-64" />
            <Skeleton className="h-64" />
          </div>
        )}
        {positions.error && <ErrorState title="Couldn't load positions" error={positions.error} onRetry={() => positions.refetch()} />}
        {positions.data && positions.data.length === 0 && (
          <Card>
            <EmptyState
              title="No open positions"
              body="Pick a market and open a leveraged position. It shows up here with a live health bar."
              action={<Link href="/" className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Browse markets</Link>}
            />
          </Card>
        )}
        {positions.data && params && positions.data.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-2">
            {[...positions.data]
              .sort((a, b) => Number(b.data.openedTs - a.data.openedTs))
              .map((p) => (
                <PositionCard key={p.address} pos={p} market={byMarket.get(p.data.market)} params={params} wallet={wallet} now={now} />
              ))}
          </div>
        )}
      </section>

      <section aria-labelledby="history">
        <Card>
          <CardHeader title={<span id="history">History</span>} subtitle="Closed, liquidated and settled positions (from the indexer)." />
          {history.isLoading ? (
            <div className="space-y-2 p-4">
              <Skeleton className="h-8" />
              <Skeleton className="h-8" />
            </div>
          ) : history.error ? (
            <div className="p-4">
              <ErrorState title="Couldn't load history" error={history.error} onRetry={() => history.refetch()} />
            </div>
          ) : closed.length === 0 ? (
            <EmptyState icon={<History className="h-8 w-8" aria-hidden />} title="No history yet" body="Positions you close, or that get liquidated or settled, are listed here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr className="border-b border-border">
                    <th scope="col" className="px-4 py-2 text-left font-normal">Market</th>
                    <th scope="col" className="px-4 py-2 text-left font-normal">Result</th>
                    <th scope="col" className="px-4 py-2 text-right font-normal">Entry → exit</th>
                    <th scope="col" className="px-4 py-2 text-right font-normal">Paid in</th>
                    <th scope="col" className="px-4 py-2 text-right font-normal">Received</th>
                    <th scope="col" className="px-4 py-2 text-right font-normal">When</th>
                  </tr>
                </thead>
                <tbody>
                  {closed.map((h) => {
                    const paidIn = BigInt(h.marginIn ?? "0") + BigInt(h.marginAdded);
                    const m = byMarket.get(h.market);
                    return (
                      <tr key={h.position} className="border-b border-border last:border-0">
                        <td className="max-w-[14rem] truncate px-4 py-2">
                          <span className={h.outcome === 0 ? "text-yes" : "text-no"}>{h.outcome === 0 ? "YES" : "NO"}</span>{" "}
                          {m?.title ?? h.market}
                        </td>
                        <td className="px-4 py-2">
                          <Badge tone={STATUS_TONE[h.status]}>{h.status}</Badge>
                          {h.cutPrice && (
                            <span className="mt-1 block text-xs text-muted-foreground">Cut to 1x at {cents(h.cutPrice)}</span>
                          )}
                          {h.partialLiquidations ? (
                            <span className="mt-1 block text-xs text-muted-foreground">
                              Partly liquidated{h.partialLiquidations > 1 ? ` ${h.partialLiquidations} times` : ""}
                              {h.lastPartialClosePrice ? ` at ${cents(h.lastPartialClosePrice)}` : ""}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">{cents(h.entryPrice ?? null)} → {h.exitPrice ? cents(h.exitPrice) : "—"}</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">{usd(paidIn)}</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">{usd(h.payout ?? "0")}</td>
                        <td className="px-4 py-2 text-right text-xs text-muted-foreground">
                          {h.closeSignature ? (
                            <a href={explorerTx(h.closeSignature)} target="_blank" rel="noreferrer" className="hover:underline">{dateTime(h.closedAt)}</a>
                          ) : (
                            dateTime(h.closedAt)
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>
    </div>
  );
}
