"use client";

import { ArrowRight, ExternalLink } from "lucide-react";
import Link from "next/link";
import { unavailableReason } from "@/components/market-card";
import { Badge, buttonClass, Card, CardHeader, Dot, EmptyState, ErrorState, focusRing, Skeleton } from "@/components/ui";
import { explorerAddress, explorerTx, PRICE_URL } from "@/lib/api";
import { amount, cents, cn, COLLATERAL, shortAddress } from "@/lib/format";
import { useMarkets, useNow, usePool, useRecentTrades, useServiceConfig, useStats } from "@/lib/hooks";
import { liquidationRule } from "@/lib/liquidation";
import { isTrading } from "@/lib/phase";
import type { MarketDto } from "@/lib/types";

function LiveMarkets({
  markets,
  isLoading,
  error,
  retry,
  now,
  pausedReason,
}: {
  markets?: MarketDto[];
  isLoading: boolean;
  error: unknown;
  retry: () => void;
  now: number;
  pausedReason: string | null;
}) {
  const { data: pool } = usePool();
  const { data: stats } = useStats();
  const listed = (markets ?? []).filter((m) => isTrading(m));
  const tradable = listed.filter((m) => !unavailableReason(m, now)).sort((a, b) => Number(a.closeTs) - Number(b.closeTs));
  const shown = tradable.slice(0, 4);
  return (
    <Card className="min-w-0">
      <CardHeader
        title={
          <span className="inline-flex items-center gap-2">
            <Dot tone={pausedReason ? "warning" : "yes"} /> {pausedReason ? "Trading paused" : "Tradable now"}
          </span>
        }
        action={
          <Link href="/market" className={cn("link rounded-sm text-xs", focusRing)}>
            {markets ? `All ${listed.length} markets` : "All markets"}
          </Link>
        }
      />
      {!pausedReason && (
        <div className="eyebrow grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem] gap-2 border-b border-border px-4 py-2.5">
          <span>Market</span>
          <span className="text-right">Yes</span>
          <span className="text-right">No</span>
        </div>
      )}
      {isLoading ? (
        <div className="divide-y divide-border">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-2 px-4 py-3.5">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="p-4">
          <ErrorState title="Couldn't load markets" error={error} onRetry={retry} />
        </div>
      ) : pausedReason ? (
        <div className="space-y-1 px-4 py-6">
          <p className="text-sm font-medium">Prices and new positions are paused</p>
          <p className="text-sm text-muted-foreground">{pausedReason}</p>
        </div>
      ) : shown.length === 0 ? (
        <div className="space-y-1 px-4 py-6">
          <p className="text-sm font-medium">Nothing is tradable this minute</p>
          <p className="text-sm text-muted-foreground">Source books are too thin right now. Markets open by themselves when they fill in.</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {shown.map((m) => (
            <li key={m.address} className="relative grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem] items-baseline gap-2 px-4 py-3 transition-colors duration-150 ease-out-quart hover:bg-accent/50">
              <div className="min-w-0">
                <Link
                  href={`/market/${m.address}`}
                  className="block truncate text-sm font-medium after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                >
                  {m.title}
                </Link>
                {m.yesLabel && <p className="truncate text-xs text-muted-foreground">YES if {m.yesLabel}</p>}
              </div>
              <span className="text-right font-mono text-sm tabular-nums text-yes">{cents(m.yes?.mark)}</span>
              <span className="text-right font-mono text-sm tabular-nums text-no">{cents(m.no?.mark)}</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="grid grid-cols-3 gap-px border-t border-border bg-border">
        {[
          { label: "Tradable", value: markets ? `${tradable.length} of ${listed.length}` : "…" },
          { label: "LP pool", value: pool ? amount(pool.lpAssets, 0) : "…" },
          { label: "Volume", value: stats ? amount(stats.volume, 0) : "…" },
        ].map((s) => (
          <div key={s.label} className="min-w-0 bg-card px-4 py-3">
            <dt className="eyebrow">{s.label}</dt>
            <dd className="mt-1 truncate font-mono text-sm tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>
      <p className="border-t border-border px-4 py-2 text-xs text-subtle">Pool and volume in {COLLATERAL}</p>
    </Card>
  );
}

const RESULT_TONE = { Won: "yes", Lost: "no", Voided: "warning" } as const;

function SettledOnDevnet() {
  const { data: trades, isLoading, error, refetch } = useRecentTrades(300);
  const { data: markets } = useMarkets();
  const byMarket = new Map((markets ?? []).map((m) => [m.address, m]));
  const settled = (trades ?? []).filter((t) => t.name === "PositionSettled").slice(0, 6);
  return (
    <Card className="min-w-0">
      <CardHeader title="Settled on devnet" subtitle="The latest positions the program paid out, each with its transaction" />
      {isLoading ? (
        <div className="space-y-2 p-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-8" />
          ))}
        </div>
      ) : error ? (
        <div className="p-4">
          <ErrorState title="Couldn't load settlements" error={error} onRetry={() => void refetch()} />
        </div>
      ) : settled.length === 0 ? (
        <EmptyState title="No settlements yet" body="Positions appear here once their market resolves and the program pays them out." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className="eyebrow px-4 py-2.5 text-left font-medium">Position</th>
                <th scope="col" className="eyebrow px-4 py-2.5 text-left font-medium">Result</th>
                <th scope="col" className="eyebrow px-4 py-2.5 text-right font-medium">Entry</th>
                <th scope="col" className="eyebrow px-4 py-2.5 text-right font-medium">
                  Paid out<span className="block normal-case tracking-normal">{COLLATERAL}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {settled.map((t) => {
                const d = t.data;
                const outcome = Number(d.outcome);
                const result = d.voided ? "Voided" : d.won ? "Won" : "Lost";
                const m = t.market ? byMarket.get(t.market) : undefined;
                return (
                  <tr key={`${t.signature}-${t.position}`} className="border-b border-border last:border-0">
                    <td className="max-w-[15rem] truncate px-4 py-2.5">
                      <span className={cn("mr-2 font-mono text-xs font-semibold", outcome === 0 ? "text-yes" : "text-no")}>{outcome === 0 ? "YES" : "NO"}</span>
                      {m?.title ?? (t.market ? shortAddress(t.market) : "—")}
                    </td>
                    <td className="px-4 py-2.5">
                      <a href={explorerTx(t.signature)} target="_blank" rel="noreferrer" className={cn("inline-flex items-center gap-1 rounded-sm hover:underline", focusRing)}>
                        <Badge tone={RESULT_TONE[result]}>{result}</Badge>
                        <ExternalLink className="h-3 w-3 text-subtle" aria-hidden />
                      </a>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{cents(d.entryPrice as string | null)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{amount(d.payout as string | null)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export default function LandingPage() {
  const { data: markets, isLoading, error, refetch } = useMarkets();
  const { data: cfg } = useServiceConfig();
  const now = useNow();
  const params = cfg?.params;
  const maxLev = params ? params.maxLeverageBps / 10_000 : 4;
  const maint = params ? params.maintMarginBps / 100 : 20;
  const rule = params ? liquidationRule(params) : null;
  const lpShare = params ? ((params.profitFeeBps * (10_000 - params.protocolShareBps)) / 1e6).toFixed(1).replace(/\.0$/, "") : null;
  const pausedReason = cfg?.dataRights?.paused ? cfg.dataRights.reason : null;

  const steps = [
    {
      title: "Pick a side",
      body: `Take YES or NO on a live market. Each side is priced at the average you would get selling $${cfg?.markNotionalUsd ?? 500} into the source's bids.`,
    },
    {
      title: "Add leverage",
      body: `Up to ${maxLev}x. The margin needed rises in a market's last day and last hour, so the leverage on offer steps down as the close nears.`,
    },
    {
      title: "Watch the liquidation line",
      body: `If equity falls to ${maint}% of the position's value, it is liquidated${rule?.partial ? ": just enough closes to restore its health" : ""}. Add margin or close at the live price to stay clear.`,
    },
    {
      title: "Settle on the result",
      body: `Before the close, leveraged positions are cut to 1x. Every share then settles at 1 or 0 ${COLLATERAL} on the source's result.`,
    },
  ];

  return (
    <div>
      <section className="grid items-start gap-10 border-b border-border pb-14 pt-2 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-14 lg:pb-16 lg:pt-12">
        <div className="space-y-6">
          <p className="inline-flex items-center gap-2 font-mono text-xs text-muted-foreground">
            <Dot tone={pausedReason ? "warning" : "yes"} />
            {pausedReason ? "Trading paused · Solana devnet · test funds only" : "Live on Solana devnet · test funds only"}
          </p>
          <h1 className="max-w-2xl text-4xl font-semibold leading-tight tracking-tight md:text-5xl">Leverage on live prediction markets.</h1>
          <p className="max-w-xl text-base text-muted-foreground">
            Take YES or NO on a real market with up to {maxLev}x. Prices come from the market&apos;s own order book, an LP pool takes the
            other side, and every share settles at 1 or 0 {COLLATERAL} on the real result.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/market" className={buttonClass({ size: "lg" })}>
              Open markets <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link href="/faucet" className={buttonClass({ variant: "secondary", size: "lg" })}>
              Get {COLLATERAL}
            </Link>
          </div>
          <p className="text-xs text-subtle">No install needed: start with a burner wallet. Network fees and rent are paid for you.</p>
        </div>
        <LiveMarkets markets={markets} isLoading={isLoading} error={error} retry={() => void refetch()} now={now} pausedReason={pausedReason} />
      </section>

      <section aria-labelledby="how" className="space-y-6 border-b border-border py-14 lg:py-16">
        <div className="max-w-2xl space-y-2">
          <p className="eyebrow">How it works</p>
          <h2 id="how" className="text-2xl font-semibold tracking-tight">
            A prediction-market price, with leverage on top.
          </h2>
        </div>
        <ol className="grid gap-px border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.title} className="bg-card p-5">
              <p className="font-mono text-xs text-subtle">0{i + 1}</p>
              <h3 className="mt-3 text-sm font-semibold">{s.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="results" className="grid items-start gap-10 border-b border-border py-14 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-14 lg:py-16">
        <div className="space-y-4">
          <p className="eyebrow">Real results</p>
          <h2 id="results" className="text-2xl font-semibold tracking-tight">
            Every position settles on its market&apos;s real result.
          </h2>
          <p className="max-w-lg text-sm text-muted-foreground">
            A winning share pays 1 {COLLATERAL} and a losing share pays 0. These are the latest positions the program paid out on devnet,
            read from its own records; each result links to its transaction.
          </p>
        </div>
        <SettledOnDevnet />
      </section>

      <section aria-label="Traders and liquidity providers" className="border-b border-border py-14 lg:py-16">
        <div className="grid gap-px border border-border bg-border md:grid-cols-2">
          <div className="flex flex-col gap-4 bg-card p-6">
            <p className="eyebrow">Traders</p>
            <h2 className="text-lg font-semibold tracking-tight">Take a view, with leverage</h2>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>Up to {maxLev}x on YES or NO</li>
              <li>Close at the live price or add margin while the market is open</li>
              <li>The most you can lose is your margin</li>
            </ul>
            <Link href="/market" className={cn(buttonClass({ variant: "secondary" }), "mt-auto self-start")}>
              Open markets
            </Link>
          </div>
          <div className="flex flex-col gap-4 bg-card p-6">
            <p className="eyebrow">Liquidity providers</p>
            <h2 className="text-lg font-semibold tracking-tight">Be the other side</h2>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>Your {COLLATERAL} takes the other side of every trade</li>
              <li>Earns open and holding fees, {lpShare ? `${lpShare}%` : "a share"} of trader profits and every losing or liquidated position</li>
              <li>Each market can reserve at most {params ? (params.marketCapBps / 100).toFixed(0) : 5}% of the pool</li>
            </ul>
            <Link href="/earn" className={cn(buttonClass({ variant: "secondary" }), "mt-auto self-start")}>
              Provide liquidity
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="verify" className="space-y-6 py-14 lg:py-16">
        <div className="max-w-2xl space-y-2">
          <p className="eyebrow">Open to inspection</p>
          <h2 id="verify" className="text-2xl font-semibold tracking-tight">
            Every number can be checked.
          </h2>
        </div>
        <div className="grid gap-px border border-border bg-border md:grid-cols-3">
          <div className="space-y-2 bg-card p-5">
            <h3 className="text-sm font-semibold">One Solana program</h3>
            <p className="text-sm text-muted-foreground">Positions, the LP pool and liquidations all live in one program, readable on the explorer.</p>
            {cfg && (
              <a href={explorerAddress(cfg.programId)} target="_blank" rel="noreferrer" className={cn("link inline-flex items-center gap-1 rounded-sm font-mono text-xs", focusRing)}>
                {shortAddress(cfg.programId, 6)} <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            )}
          </div>
          <div className="space-y-2 bg-card p-5">
            <h3 className="text-sm font-semibold">Signed quotes</h3>
            <p className="text-sm text-muted-foreground">
              Every trade uses a price signed by a dedicated key, and the signed quotes are public{pausedReason ? " (withheld for paused markets)" : ""}.
            </p>
            <a href={`${PRICE_URL}/signed-prices`} target="_blank" rel="noreferrer" className={cn("link inline-flex items-center gap-1 rounded-sm font-mono text-xs", focusRing)}>
              /signed-prices <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          </div>
          <div className="space-y-2 bg-card p-5">
            <h3 className="text-sm font-semibold">Source order books</h3>
            <p className="text-sm text-muted-foreground">
              {pausedReason
                ? "While trading is paused, market pages show no source prices or order books."
                : "Each market page links the raw order book behind its price, so you can check the mark yourself."}
            </p>
            <Link href="/market" className={cn("link inline-flex items-center gap-1 rounded-sm text-xs", focusRing)}>
              Browse markets <ArrowRight className="h-3 w-3" aria-hidden />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
