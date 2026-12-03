"use client";

import { BPS, PRICE_SCALE, USD, vaultMath } from "@solpred/sdk";
import { ArrowRight, ExternalLink } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { unavailableReason } from "@/components/market-card";
import { buttonClass, Card, CardHeader, Dot, ErrorState, focusRing, Skeleton } from "@/components/ui";
import { explorerAddress, PRICE_URL } from "@/lib/api";
import { cents, cn, pct, shortAddress, usd } from "@/lib/format";
import { useMarkets, useNow, usePool, useServiceConfig, useStats } from "@/lib/hooks";
import { liquidationRule } from "@/lib/liquidation";
import { isTrading } from "@/lib/phase";
import type { ConfigParamsDto, MarketDto } from "@/lib/types";

const STEPS_BPS = [10_000n, 15_000n, 20_000n, 25_000n, 30_000n, 35_000n, 40_000n];
const EXAMPLE_PRICE = (PRICE_SCALE * 40n) / 100n;
const EXAMPLE_MARGIN = 100n * USD;

function workedExample(params: ConfigParamsDto) {
  try {
    const maxBps = BigInt(params.maxLeverageBps);
    const floor = vaultMath.liqFloorOf(params, EXAMPLE_PRICE);
    const steps = STEPS_BPS.filter((s) => s <= maxBps);
    const capped = floor > 0n ? vaultMath.maxOpenLeverageBps(steps, EXAMPLE_MARGIN, EXAMPLE_PRICE, BigInt(params.openFeeBps), BigInt(params.maintMarginBps), floor) : null;
    const lev = capped !== null && capped < maxBps ? capped : maxBps;
    const o = vaultMath.openAmounts(EXAMPLE_MARGIN, lev, EXAMPLE_PRICE, BigInt(params.openFeeBps));
    const liq = vaultMath.fullyPaid(o.margin, o.openFee, 0n, o.shares, EXAMPLE_PRICE)
      ? 0n
      : vaultMath.liquidationPrice(o.margin, o.shares, EXAMPLE_PRICE, BigInt(params.maintMarginBps), 0n, floor);
    const win = vaultMath.closeAmounts(o.margin, o.shares, EXAMPLE_PRICE, PRICE_SCALE, 0n, BigInt(params.profitFeeBps), BigInt(params.protocolShareBps));
    const holdPerDay = (o.notional * BigInt(params.holdingFeeBpsPerDay)) / BPS;
    return { lev: Number(lev) / 10_000, ...o, liq, winPayout: win.toTrader, holdPerDay };
  } catch {
    return null;
  }
}

function Row({ label, value, tone }: { label: string; value: ReactNode; tone?: "yes" | "no" | "warning" }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("text-right font-mono tabular-nums", tone === "yes" && "text-yes", tone === "no" && "text-no", tone === "warning" && "text-warning")}>{value}</dd>
    </div>
  );
}

function LiveMarkets({ markets, isLoading, error, retry, now }: { markets?: MarketDto[]; isLoading: boolean; error: unknown; retry: () => void; now: number }) {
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
            <Dot tone="yes" /> Tradable now
          </span>
        }
        action={
          <Link href="/market" className={cn("link rounded-sm text-xs", focusRing)}>
            {markets ? `All ${listed.length} markets` : "All markets"}
          </Link>
        }
      />
      <div className="eyebrow grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem] gap-2 border-b border-border px-4 py-2.5">
        <span>Market</span>
        <span className="text-right">Yes</span>
        <span className="text-right">No</span>
      </div>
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
                <p className="truncate text-xs text-muted-foreground">YES if {m.yesLabel}</p>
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
          { label: "LP pool", value: pool ? usd(pool.lpAssets, 0) : "…" },
          { label: "Volume", value: stats ? usd(stats.volume, 0) : "…" },
        ].map((s) => (
          <div key={s.label} className="min-w-0 bg-card px-4 py-3">
            <dt className="eyebrow">{s.label}</dt>
            <dd className="mt-1 truncate font-mono text-sm tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>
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
  const ex = params ? workedExample(params) : null;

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
      body: "Before the close, leveraged positions are cut to 1x. Every position then settles at $1 or $0 a share on the source's result.",
    },
  ];

  return (
    <div>
      <section className="grid items-start gap-10 border-b border-border pb-14 pt-2 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-14 lg:pb-16 lg:pt-12">
        <div className="space-y-6">
          <p className="inline-flex items-center gap-2 font-mono text-xs text-muted-foreground">
            <Dot tone="yes" />
            Live on Solana devnet · test funds only
          </p>
          <h1 className="max-w-2xl text-4xl font-semibold leading-tight tracking-tight md:text-5xl">Leverage on live prediction markets.</h1>
          <p className="max-w-xl text-base text-muted-foreground">
            Take YES or NO on a real market with up to {maxLev}x. Prices come from the market&apos;s own order book, an LP pool takes the
            other side, and every position settles at $1 or $0 on the real result.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/market" className={buttonClass({ size: "lg" })}>
              Open markets <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link href="/faucet" className={buttonClass({ variant: "secondary", size: "lg" })}>
              Get test USDC
            </Link>
          </div>
          <p className="text-xs text-subtle">No install needed: start with a burner wallet. Network fees and rent are paid for you.</p>
        </div>
        <LiveMarkets markets={markets} isLoading={isLoading} error={error} retry={() => void refetch()} now={now} />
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

      <section aria-labelledby="example" className="grid items-start gap-10 border-b border-border py-14 lg:grid-cols-2 lg:gap-14 lg:py-16">
        <div className="space-y-4">
          <p className="eyebrow">Example</p>
          <h2 id="example" className="text-2xl font-semibold tracking-tight">
            $100 on YES at 40¢{ex ? `, at ${ex.lev}x` : ""}
          </h2>
          <p className="max-w-lg text-sm text-muted-foreground">
            Your $100 of margin, less the open fee, holds {ex ? `${usd(ex.notional, 0)} of YES` : "a leveraged position in YES"}. If YES
            resolves, every share pays $1. If YES falls to the liquidation price first, the position is liquidated. The most you can lose
            is the margin you put in.
          </p>
          <p className="max-w-lg text-xs text-subtle">Worked out with the protocol&apos;s live parameters. A real quote also depends on the market&apos;s close time and how full it is.</p>
        </div>
        <Card>
          <CardHeader title="Position preview" subtitle="Hypothetical: 40¢ YES, $100 margin" />
          {ex ? (
            <dl className="divide-y divide-border px-4 text-sm">
              <Row label="Leverage" value={`${ex.lev}x`} />
              <Row label="Position size" value={`${usd(ex.notional)} · ${(Number(ex.shares) / 1e6).toFixed(1)} sh`} />
              <Row label="Open fee" value={usd(ex.openFee)} />
              <Row label="If YES hits $1" value={`${usd(ex.winPayout)} · +${usd(ex.winPayout - EXAMPLE_MARGIN)}`} tone="yes" />
              <Row label="Most you can lose" value={`${usd(EXAMPLE_MARGIN)}, your margin`} tone="no" />
              <Row
                label="Liquidation"
                value={ex.liq === 0n ? "None, paid in full" : `YES at ${cents(ex.liq)} · ${pct((Number(EXAMPLE_PRICE) - Number(ex.liq)) / Number(EXAMPLE_PRICE))} below`}
                tone="warning"
              />
              <Row label="Holding fee" value={`${usd(ex.holdPerDay)} a day`} />
            </dl>
          ) : (
            <div className="space-y-3 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-5" />
              ))}
            </div>
          )}
        </Card>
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
              <li>Your USDC takes the other side of every trade</li>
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
            <p className="text-sm text-muted-foreground">Every trade uses a price signed by a dedicated key, and every signed quote is public.</p>
            <a href={`${PRICE_URL}/signed-prices`} target="_blank" rel="noreferrer" className={cn("link inline-flex items-center gap-1 rounded-sm font-mono text-xs", focusRing)}>
              /signed-prices <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          </div>
          <div className="space-y-2 bg-card p-5">
            <h3 className="text-sm font-semibold">Source order books</h3>
            <p className="text-sm text-muted-foreground">Each market page links the raw order book behind its price, so you can check the mark yourself.</p>
            <Link href="/market" className={cn("link inline-flex items-center gap-1 rounded-sm text-xs", focusRing)}>
              Browse markets <ArrowRight className="h-3 w-3" aria-hidden />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
