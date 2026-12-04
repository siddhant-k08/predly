"use client";

import { vaultMath } from "@solpred/sdk";
import { Flame } from "lucide-react";
import Link from "next/link";
import { PositionCard } from "@/components/positions";
import { Badge, Button, buttonClass, Card, CardHeader, EmptyState, ErrorState, focusRing, PageHeader, Skeleton, Stat, StatStrip } from "@/components/ui";
import { useWallet } from "@/components/wallet";
import type { Address } from "@solana/kit";
import { stalePortfolioMark } from "@/lib/freshness";
import { explorerTx } from "@/lib/api";
import { amount, cents, cn, COLLATERAL, dateTime, signedAmount } from "@/lib/format";
import { useEarlierHistory, useMarkets, useNow, usePositionHistory, usePositions, useServiceConfig, useUsdcBalance } from "@/lib/hooks";
import type { MarketDto, PositionHistoryDto } from "@/lib/types";

const STATUS_TONE: Record<PositionHistoryDto["status"], "yes" | "no" | "warning" | "neutral" | "primary"> = {
  open: "primary",
  closed: "neutral",
  won: "yes",
  lost: "no",
  liquidated: "no",
  voided: "warning",
};

const th = "eyebrow px-4 py-2.5 font-medium";
const td = "px-4 py-2.5";

export default function PortfolioPage() {
  const { wallet, ready, selectBurner } = useWallet();
  const { data: cfg } = useServiceConfig();
  const { data: markets, dataUpdatedAt, isRefetchError } = useMarkets();
  const positions = usePositions(wallet?.address);
  const { data: balance } = useUsdcBalance(wallet?.address);
  const now = useNow();

  if (!ready) return <Skeleton className="h-40" />;
  if (!wallet) {
    return (
      <div className="space-y-6">
        <PageHeader title="Portfolio" />
        <Card>
          <EmptyState
            title="Connect to see your positions"
            body="A burner wallet is the fastest way to try it: no install and no SOL needed."
            action={
              <Button onClick={() => void selectBurner()}>
                <Flame className="h-4 w-4" aria-hidden /> Use burner wallet
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const params = cfg?.params;
  const byMarket = new Map((markets ?? []).map((m) => {
    const stale = stalePortfolioMark(m, cfg?.quoteTtlSecs ?? 20, dataUpdatedAt, now, isRefetchError);
    return [m.address, stale && !m.stale ? { ...m, stale: true } : m] as const;
  }));
  const open = positions.data;
  let marginTotal = 0n;
  let pnlTotal = 0n;
  let priced = 0;
  let stale = 0;
  let staleFrom: number | null = null;
  for (const p of open ?? []) {
    marginTotal += p.data.margin;
    const m = byMarket.get(p.data.market);
    const side = p.data.outcome === 0 ? m?.yes : m?.no;
    if (!params || !side?.mark) continue;
    if (m?.stale) {
      stale++;
      if (m.priceTs !== null) staleFrom = staleFrom === null ? m.priceTs : Math.min(staleFrom, m.priceTs);
      continue;
    }
    pnlTotal += vaultMath.positionHealth(p.data, BigInt(side.mark), BigInt(Math.floor(now)), params).pnl;
    priced++;
  }
  const count = open?.length ?? 0;
  const pnlReady = open !== undefined && params !== undefined && markets !== undefined;

  return (
    <div className="space-y-8">
      <PageHeader title="Portfolio" />

      <StatStrip>
        <Stat
          label="Devnet test USDC"
          value={balance === undefined ? "…" : amount(balance)}
          hint={
            <Link href="/faucet" className={cn("link rounded-sm", focusRing)}>
              Get more
            </Link>
          }
        />
        <Stat label="Open positions" value={open ? count : positions.error ? "—" : "…"} />
        <Stat label="Margin at work" value={open ? amount(marginTotal) : positions.error ? "—" : "…"} hint={COLLATERAL} />
        <Stat
          label="Unrealized P&L"
          value={
            !pnlReady ? (
              positions.error ? "—" : "…"
            ) : count > 0 && priced === 0 ? (
              "—"
            ) : (
              <span className={cn(pnlTotal > 0n && "text-yes", pnlTotal < 0n && "text-no")}>{signedAmount(pnlTotal)}</span>
            )
          }
          hint={
            cfg?.dataRights?.paused && count > 0
              ? "Prices are paused"
              : pnlReady && count > 0 && priced < count
                ? priced === 0
                  ? stale > 0
                    ? `Only stale prices, the oldest from ${dateTime(staleFrom)}`
                    : "No live price for your positions"
                  : `${priced} of ${count} positions at live prices; ${stale > 0 ? `${stale} left out with a stale price from ${dateTime(staleFrom)}` : "the rest have no live price"}`
                : COLLATERAL
          }
        />
      </StatStrip>

      <section aria-labelledby="open" className="space-y-2.5">
        <h2 id="open" className="eyebrow">
          Open positions{positions.data ? <span className="text-subtle"> · {positions.data.length}</span> : null}
        </h2>
        {positions.isLoading && (
          <div className="space-y-3">
            <Skeleton className="h-48" />
            <Skeleton className="h-48" />
          </div>
        )}
        {positions.error && !positions.data && <ErrorState title="Couldn't load positions" error={positions.error} onRetry={() => positions.refetch()} />}
        {positions.isRefetchError && positions.data && <p role="status" className="text-xs text-warning">Position refresh delayed. Showing the last successful read from {dateTime(positions.dataUpdatedAt / 1000)}.</p>}
        {positions.data && !positions.isRefetchError && positions.data.length === 0 && (
          <Card>
            <EmptyState
              title="No open positions"
              body="Pick a market and open a leveraged position. It shows up here with a live health bar."
              action={
                <Link href="/market" className={buttonClass()}>
                  Browse markets
                </Link>
              }
            />
          </Card>
        )}
        {positions.data && params && positions.data.length > 0 && (
          <div className="space-y-3">
            {[...positions.data]
              .sort((a, b) => Number(b.data.openedTs - a.data.openedTs))
              .map((p) => (
                <PositionCard key={p.address} pos={p} market={byMarket.get(p.data.market)} params={params} wallet={wallet} now={now} />
              ))}
          </div>
        )}
      </section>

      <PortfolioHistory key={wallet.address} owner={wallet.address} byMarket={byMarket} />
    </div>
  );
}

function PortfolioHistory({ owner, byMarket }: { owner: Address; byMarket: Map<string, MarketDto> }) {
  const history = usePositionHistory(owner);
  const earlier = useEarlierHistory(owner, history.data);
  const closed = earlier.rows.filter((h) => h.status !== "open");
  return (
    <section aria-labelledby="history">
      <Card>
        <CardHeader title={<span id="history">History</span>} subtitle="Closed, liquidated and settled positions" />
        {history.isLoading ? (
          <div className="space-y-2 p-4">
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
          </div>
        ) : history.error && !earlier.pinned ? (
          <div className="p-4">
            <ErrorState title="Couldn't load history" error={history.error} onRetry={() => history.refetch()} />
          </div>
        ) : closed.length === 0 ? (
          <EmptyState title="No history yet" body="Positions you close, or that get liquidated or settled, are listed here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={cn(th, "text-left")}>Market</th>
                  <th scope="col" className={cn(th, "text-left")}>Result</th>
                  <th scope="col" className={cn(th, "text-right")}>Entry → exit</th>
                  <th scope="col" className={cn(th, "text-right")}>
                    Paid in<span className="block normal-case tracking-normal">{COLLATERAL}</span>
                  </th>
                  <th scope="col" className={cn(th, "text-right")}>
                    Received<span className="block normal-case tracking-normal">{COLLATERAL}</span>
                  </th>
                  <th scope="col" className={cn(th, "text-right")}>When</th>
                </tr>
              </thead>
              <tbody>
                {closed.map((h) => {
                  const paidIn = h.marginIn === undefined ? null : BigInt(h.marginIn) + BigInt(h.marginAdded);
                  const sideName = h.outcome === 0 ? "YES" : h.outcome === 1 ? "NO" : "—";
                  const m = byMarket.get(h.market);
                  return (
                    <tr key={h.position} className="border-b border-border last:border-0">
                      <td className={cn(td, "max-w-[16rem] truncate")}>
                        <span className={cn("mr-2 font-mono text-xs font-semibold", h.outcome === 0 ? "text-yes" : h.outcome === 1 ? "text-no" : "text-subtle")}>{sideName}</span>
                        {m?.title ?? h.market}
                      </td>
                      <td className={td}>
                        <Badge tone={STATUS_TONE[h.status]} className="capitalize">{h.status}</Badge>
                        {h.cutPrice && (
                          <span className="mt-1 block text-xs text-muted-foreground">
                            Cut to 1x at {h.closing === "cut" ? "the closing mark, " : ""}{cents(h.cutPrice)}
                          </span>
                        )}
                        {h.closing === "closed" && <span className="mt-1 block text-xs text-muted-foreground">Closed out at the closing mark</span>}
                        {h.reduces ? (
                          <span className="mt-1 block text-xs text-muted-foreground">
                            Partly closed{h.reduces > 1 ? ` ${h.reduces} times` : ""}{h.lastReducePrice ? `, last at ${cents(h.lastReducePrice)}` : ""}
                          </span>
                        ) : null}
                        {h.partialLiquidations ? (
                          <span className="mt-1 block text-xs text-muted-foreground">
                            Partly liquidated{h.partialLiquidations > 1 ? ` ${h.partialLiquidations} times` : ""}
                            {h.lastPartialClosePrice ? ` at ${cents(h.lastPartialClosePrice)}` : ""}
                          </span>
                        ) : null}
                      </td>
                      <td className={cn(td, "whitespace-nowrap text-right font-mono tabular-nums")}>
                        {cents(h.entryPrice ?? null)} → {h.exitPrice ? cents(h.exitPrice) : "—"}
                      </td>
                      <td className={cn(td, "text-right font-mono tabular-nums")}>{paidIn === null ? "—" : amount(paidIn)}</td>
                      <td className={cn(td, "text-right font-mono tabular-nums")}>{amount(BigInt(h.payout ?? "0") + BigInt(h.reducedPayout ?? "0"))}</td>
                      <td className={cn(td, "whitespace-nowrap text-right text-xs text-muted-foreground")}>
                        {h.closeSignature ? (
                          <a href={explorerTx(h.closeSignature)} target="_blank" rel="noreferrer" className={cn("rounded-sm hover:underline", focusRing)}>
                            {dateTime(h.closedAt)}
                          </a>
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
        {!history.isLoading && (!history.error || earlier.pinned) && earlier.mayHaveMore && (
          <div className="space-y-2 border-t border-border p-4">
            <Button variant="secondary" size="sm" loading={earlier.status === "loading"} onClick={() => void earlier.loadEarlier()}>
              Load earlier positions
            </Button>
            {earlier.status === "error" && <p role="alert" className="text-xs text-destructive">Couldn&apos;t load earlier positions. Try again.</p>}
          </div>
        )}
        {earlier.pinned && <Button variant="secondary" size="sm" disabled={earlier.status === "loading"} onClick={earlier.showLatest}>Show latest history</Button>}
        {earlier.status === "end" && <p className="border-t border-border p-4 text-xs text-muted-foreground">That&apos;s the start of your history.</p>}
      </Card>
    </section>
  );
}
