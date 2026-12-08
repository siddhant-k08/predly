"use client";

import { ArrowRight, ArrowUpRight, CircleCheck, ExternalLink, SlidersHorizontal, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useCallback, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { CountUp, DotTexture, MonoChip, Reveal, TrendLine, TypedText, UtcClock } from "@/components/landing";
import { unavailableReason } from "@/components/market-card";
import { Badge, buttonClass, Card, CardHeader, Dot, EmptyState, ErrorState, focusRing, Skeleton } from "@/components/ui";
import { explorerAddress, explorerTx, PRICE_URL } from "@/lib/api";
import { amount, cents, cn, COLLATERAL, countdown, shortAddress } from "@/lib/format";
import { useMarkets, useNow, usePool, usePoolHistory, usePriceHistory, useRecentTrades, useServiceConfig, useStats } from "@/lib/hooks";
import { liquidationRule } from "@/lib/liquidation";
import { isTrading } from "@/lib/phase";
import type { MarketDto, TradeEventDto } from "@/lib/types";

const panel = "rounded-[1.75rem] border border-border";
const h2 = "text-3xl font-normal leading-[1.08] tracking-[-0.025em] text-balance md:text-5xl";

function tradableNow(markets: MarketDto[] | undefined, now: number): MarketDto[] {
  return (markets ?? [])
    .filter((m) => isTrading(m) && !unavailableReason(m, now))
    .sort((a, b) => Number(a.closeTs) - Number(b.closeTs));
}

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
  const tradable = tradableNow(markets, now);
  const shown = tradable.slice(0, 4);
  return (
    <Card className="min-w-0 overflow-hidden rounded-2xl">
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
const resultOf = (t: TradeEventDto) => (t.data.voided ? "Voided" : t.data.won ? "Won" : "Lost");

function SettledOnDevnet() {
  const { data: trades, isLoading, error, refetch } = useRecentTrades(300);
  const { data: markets } = useMarkets();
  const byMarket = new Map((markets ?? []).map((m) => [m.address, m]));
  const settled = (trades ?? []).filter((t) => t.name === "PositionSettled").slice(0, 6);
  return (
    <Card className="min-w-0 overflow-hidden rounded-2xl">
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
                const result = resultOf(t);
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

function HeroCard({ market, now, pausedReason, loading }: { market?: MarketDto; now: number; pausedReason: string | null; loading: boolean }) {
  return (
    <div className="w-full rounded-2xl border border-border-strong/70 bg-background/75 p-4 backdrop-blur-md md:w-[23rem]">
      <div className="flex items-center justify-between gap-3 font-mono text-[0.6875rem] uppercase tracking-wide text-muted-foreground">
        <span className="inline-flex items-center gap-2">
          <span className={cn("h-1.5 w-1.5 rounded-full", pausedReason ? "bg-warning" : "live-pulse bg-yes")} aria-hidden />
          {pausedReason ? "Trading paused" : "Tradable now"}
        </span>
        {market && <span className="tabular-nums">Ends in {countdown(market.closeTs, now)}</span>}
      </div>
      {pausedReason ? (
        <p className="mt-3 text-sm text-muted-foreground">{pausedReason}</p>
      ) : loading ? (
        <div className="mt-3 space-y-2">
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-10" />
        </div>
      ) : !market ? (
        <p className="mt-3 text-sm text-muted-foreground">Nothing is tradable this minute. Markets open by themselves when their source books fill in.</p>
      ) : (
        <>
          <p className="mt-3 min-h-10 text-sm font-medium leading-5">
            <TypedText text={market.title} />
          </p>
          {market.yesLabel && <p className="mt-0.5 truncate text-xs text-muted-foreground">YES if {market.yesLabel}</p>}
          <div className="mt-3 grid grid-cols-2 gap-2">
            {(["yes", "no"] as const).map((side) => (
              <Link
                key={side}
                href={`/market/${market.address}?side=${side}`}
                className={cn(
                  "flex h-11 items-center justify-between rounded-lg border px-3 transition-colors duration-150 ease-out-quart",
                  focusRing,
                  side === "yes" ? "border-yes/30 text-yes hover:border-yes/70 hover:bg-yes-soft" : "border-no/30 text-no hover:border-no/70 hover:bg-no-soft",
                )}
              >
                <span className="text-xs font-semibold">{side.toUpperCase()}</span>
                <span className="font-mono text-sm tabular-nums">{cents(market[side]?.mark)}</span>
              </Link>
            ))}
          </div>
          <p className="mt-3 font-mono text-[0.6875rem] text-subtle">Line behind: this market&apos;s YES mark as the price service recorded it</p>
        </>
      )}
    </div>
  );
}

function Hero({ markets, loading, now, pausedReason, maxLev }: { markets?: MarketDto[]; loading: boolean; now: number; pausedReason: string | null; maxLev: number }) {
  const featured = pausedReason ? undefined : tradableNow(markets, now)[0];
  const { data: history } = usePriceHistory(featured?.address);
  const series = useMemo(() => (history ?? []).map((p) => p.yes).filter((v): v is number => v !== null).slice(-360), [history]);
  const open = (markets ?? []).filter((m) => isTrading(m)).length;
  return (
    <section aria-labelledby="hero-title" className={cn(panel, "relative isolate overflow-hidden bg-card")}>
      <div className="absolute inset-x-0 top-[8%] -z-10 h-[11%] opacity-60 md:top-[13%] md:h-[34%]">
        {series.length > 1 && <TrendLine key={featured?.address} values={series} tone="yes" fill={false} flow className="h-full w-full" />}
      </div>
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-card from-45% via-card/70 via-60% to-transparent" />
      <DotTexture className="-z-10" />
      <div className="flex min-h-[36rem] flex-col justify-between gap-12 p-5 md:min-h-[40rem] md:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-[0.6875rem] uppercase tracking-wide text-muted-foreground">
          <span className="inline-flex items-center gap-2">
            <span className={cn("h-1.5 w-1.5 rounded-full", pausedReason ? "bg-warning" : "live-pulse bg-yes")} aria-hidden />
            {pausedReason ? "Trading paused · Solana devnet" : `Live on Solana devnet · ${markets ? `${open} markets listed` : "loading markets"}`}
          </span>
          <span className="inline-flex items-center gap-4">
            <span className="hidden sm:inline">Test funds only</span>
            <UtcClock />
          </span>
        </div>
        <div className="grid items-end gap-10 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="max-w-3xl">
            <h1 id="hero-title" className="text-[2.75rem] font-normal leading-[1.02] tracking-[-0.035em] text-balance sm:text-6xl md:text-7xl">
              Leverage on live prediction markets
            </h1>
            <p className="mt-5 max-w-xl text-base text-muted-foreground md:text-lg">
              Take YES or NO on a real market with up to {maxLev}x. An LP pool takes the other side, and every share settles at 1 or 0 {COLLATERAL} on the real result.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/market" className={cn(buttonClass({ size: "lg" }), "rounded-xl")}>
                Start trading <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link href="/faucet" className={cn(buttonClass({ variant: "outline", size: "lg" }), "rounded-xl")}>
                Get {COLLATERAL}
              </Link>
            </div>
          </div>
          <HeroCard market={featured} now={now} pausedReason={pausedReason} loading={loading} />
        </div>
      </div>
    </section>
  );
}

function PathCard({ href, label, children, delay }: { href: string; label: string; children: ReactNode; delay: number }) {
  return (
    <Reveal delay={delay} className="min-w-0">
      <Link
        href={href}
        className={cn(panel, "group relative flex h-[22rem] flex-col justify-between overflow-hidden bg-card p-6 transition-colors duration-200 ease-out-quart hover:border-border-strong", focusRing)}
      >
        <DotTexture className="opacity-60" />
        <div className="relative min-w-0">{children}</div>
        <div className="relative flex items-end justify-between gap-4">
          <span className="text-3xl font-normal tracking-[-0.02em]">{label}</span>
          <span className="grid h-9 w-9 place-items-center rounded-lg border border-border-strong transition-colors duration-200 ease-out-quart group-hover:bg-foreground group-hover:text-background">
            <ArrowUpRight className="h-4 w-4" aria-hidden />
          </span>
        </div>
      </Link>
    </Reveal>
  );
}

function Paths({ markets, now, maxLev }: { markets?: MarketDto[]; now: number; maxLev: number }) {
  const { data: pool } = usePool();
  const { data: poolHistory } = usePoolHistory();
  const { data: trades } = useRecentTrades(300);
  const top = tradableNow(markets, now).slice(0, 3);
  const share = (poolHistory ?? []).map((p) => p.sharePrice).filter((v) => Number.isFinite(v));
  const lastShare = share.at(-1);
  const settled = (trades ?? []).filter((t) => t.name === "PositionSettled").slice(0, 3);
  return (
    <section aria-labelledby="paths-title" className="mt-24 md:mt-32">
      <Reveal>
        <h2 id="paths-title" className={cn(h2, "mx-auto max-w-3xl text-center")}>
          Take a view on what happens next.
          <span className="block text-muted-foreground">Or be the other side.</span>
        </h2>
      </Reveal>
      <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-3">
        <PathCard href="/market" label="Trade" delay={0}>
          <MonoChip>Up to {maxLev}x · YES or NO</MonoChip>
          <ul className="mt-5 space-y-2.5">
            {top.length === 0 ? (
              <li className="text-sm text-muted-foreground">Live prices appear here while markets are tradable.</li>
            ) : (
              top.map((m) => (
                <li key={m.address} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-3 text-sm">
                  <span className="truncate text-muted-foreground">{m.title}</span>
                  <span className="font-mono tabular-nums text-yes">{cents(m.yes?.mark)}</span>
                  <span className="font-mono tabular-nums text-no">{cents(m.no?.mark)}</span>
                </li>
              ))
            )}
          </ul>
        </PathCard>
        <PathCard href="/earn" label="Earn" delay={90}>
          <MonoChip>LP share price{lastShare ? ` · ${lastShare.toFixed(4)}` : ""}</MonoChip>
          <TrendLine values={share} className="mt-5 h-24 w-full" />
          <p className="mt-3 text-sm text-muted-foreground">
            {pool ? `${amount(pool.lpAssets, 0)} ${COLLATERAL} takes the other side of every trade.` : "The pool takes the other side of every trade."}
          </p>
        </PathCard>
        <PathCard href="/docs/lifecycle" label="Settle" delay={180}>
          <MonoChip>Paid out on chain</MonoChip>
          <ul className="mt-5 space-y-2.5">
            {settled.length === 0 ? (
              <li className="text-sm text-muted-foreground">Settled positions appear here once their markets resolve.</li>
            ) : (
              settled.map((t) => {
                const r = resultOf(t);
                return (
                  <li key={`${t.signature}-${t.position}`} className="flex items-center justify-between gap-3 text-sm">
                    <Badge tone={RESULT_TONE[r]}>{r}</Badge>
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {amount(t.data.payout as string | null)} <span className="text-subtle">paid</span>
                    </span>
                  </li>
                );
              })
            )}
          </ul>
        </PathCard>
      </div>
    </section>
  );
}

type TabKey = "open" | "manage" | "settle";

function Workflow({
  markets,
  isLoading,
  error,
  retry,
  now,
  pausedReason,
  facts,
}: {
  markets?: MarketDto[];
  isLoading: boolean;
  error: unknown;
  retry: () => void;
  now: number;
  pausedReason: string | null;
  facts: { maxLev: number; maint: number; depth: number; partial: boolean };
}) {
  const id = useId();
  const [tab, setTab] = useState<TabKey>("open");
  const tabs: { key: TabKey; icon: ReactNode; title: string; sub: string; chip: string; heading: string; body: string; points: string[] }[] = [
    {
      key: "open",
      icon: <TrendingUp className="h-4 w-4" aria-hidden />,
      title: "Open",
      sub: "Pick a side",
      chip: "Signed quote",
      heading: "Take a side with leverage.",
      body: `Each side is priced at the average you would get selling $${facts.depth} into the source's bids. Pick YES or NO and up to ${facts.maxLev}x; the margin needed rises in a market's last day and last hour.`,
      points: ["Every trade carries a quote signed by a dedicated price key", "Network fees and rent are paid for you", "Start with a burner wallet, no install"],
    },
    {
      key: "manage",
      icon: <SlidersHorizontal className="h-4 w-4" aria-hidden />,
      title: "Manage",
      sub: "Stay clear",
      chip: "Live health",
      heading: "Watch the liquidation line.",
      body: `If equity falls to ${facts.maint}% of the position's value, it is liquidated${facts.partial ? ", and only enough closes to restore its health" : ""}. Add margin, reduce or close at the live price while the market is open.`,
      points: ["The most you can lose is your margin", "Reduce part of a position at the live price", "Health and liquidation price update with every mark"],
    },
    {
      key: "settle",
      icon: <CircleCheck className="h-4 w-4" aria-hidden />,
      title: "Settle",
      sub: "On the result",
      chip: "1 or 0",
      heading: "Settle on the real result.",
      body: `Before the close, leveraged positions are cut to 1x. Every share then settles at 1 or 0 ${COLLATERAL} on the source's result, paid out by the program.`,
      points: ["Settlement is open to anyone", "Every payout links to its transaction", "Voided markets refund their positions"],
    },
  ];
  const active = tabs.find((t) => t.key === tab)!;
  const onKey = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      const i = tabs.findIndex((t) => t.key === tab);
      const next = e.key === "ArrowRight" ? (i + 1) % tabs.length : e.key === "ArrowLeft" ? (i + tabs.length - 1) % tabs.length : -1;
      if (next < 0) return;
      e.preventDefault();
      setTab(tabs[next]!.key);
      document.getElementById(`${id}-tab-${tabs[next]!.key}`)?.focus();
    },
    [tab, tabs, id],
  );
  return (
    <section aria-labelledby="workflow-title" className={cn(panel, "mt-24 bg-[oklch(0.125_0.004_255)] px-5 py-16 md:mt-32 md:px-10 md:py-24")}>
      <Reveal className="text-center">
        <h2 id="workflow-title" className={cn(h2, "mx-auto max-w-3xl")}>
          One program.
          <span className="block">Every step of a trade.</span>
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-sm text-muted-foreground md:text-base">
          Positions, the LP pool, liquidations and payouts all live in one Solana program. Open, manage and settle from the same screen.
        </p>
      </Reveal>
      <div role="tablist" aria-label="Steps of a trade" onKeyDown={onKey} className="mx-auto mt-10 grid max-w-2xl grid-cols-3 gap-1 rounded-2xl border border-border bg-card/60 p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            id={`${id}-tab-${t.key}`}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            aria-controls={`${id}-panel`}
            tabIndex={tab === t.key ? 0 : -1}
            onClick={() => setTab(t.key)}
            className={cn(
              "flex flex-col items-center gap-1 rounded-xl px-2 py-3 transition-colors duration-200 ease-out-quart",
              focusRing,
              tab === t.key ? "bg-background text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.icon}
            <span className="text-base md:text-lg">{t.title}</span>
            <span className="hidden text-xs text-subtle sm:block">{t.sub}</span>
          </button>
        ))}
      </div>
      <div className="mt-12 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-14">
        <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tab}`} key={tab} className="reveal" data-shown="">
          <MonoChip>{active.chip}</MonoChip>
          <h3 className="mt-5 text-3xl font-normal tracking-[-0.025em] md:text-4xl">{active.heading}</h3>
          <p className="mt-4 max-w-lg text-sm text-muted-foreground md:text-base">{active.body}</p>
          <ul className="mt-6 max-w-sm divide-y divide-border border-y border-border">
            {active.points.map((p) => (
              <li key={p} className="py-3 text-sm">
                {p}
              </li>
            ))}
          </ul>
        </div>
        <LiveMarkets markets={markets} isLoading={isLoading} error={error} retry={retry} now={now} pausedReason={pausedReason} />
      </div>
    </section>
  );
}

const usd0 = (v: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(v);
const int0 = (v: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(v));

function Numbers() {
  const { data: stats } = useStats();
  const { data: pool } = usePool();
  const { data: poolHistory } = usePoolHistory();
  const assets = (poolHistory ?? []).map((p) => Number(p.lpAssets) / 1e6).filter((v) => Number.isFinite(v));
  const cells: { chip: ReactNode; value: number | null; format: (v: number) => string; caption: string }[] = [
    { chip: <MonoChip code>PositionOpened</MonoChip>, value: stats ? stats.opens : null, format: int0, caption: "Positions opened" },
    { chip: <MonoChip>Opening notional</MonoChip>, value: stats ? Number(stats.volume) / 1e6 : null, format: usd0, caption: `Volume, ${COLLATERAL}` },
    { chip: <MonoChip code>PositionSettled</MonoChip>, value: stats ? stats.settlements : null, format: int0, caption: "Positions paid out on their result" },
    { chip: <TrendLine values={assets} className="h-6 w-28" fill={false} />, value: pool ? Number(pool.lpAssets) / 1e6 : null, format: usd0, caption: `LP pool, ${COLLATERAL}` },
  ];
  return (
    <section aria-labelledby="numbers-title" className="mt-24 md:mt-32">
      <Reveal className="text-center">
        <h2 id="numbers-title" className={cn(h2, "mx-auto max-w-3xl")}>
          Running on devnet, in the open.
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-sm text-muted-foreground md:text-base">
          Read live from the program&apos;s own events by the indexer. Every figure here is devnet activity with {COLLATERAL}, which has no value.
        </p>
      </Reveal>
      <Reveal delay={80} className="mt-12">
        <ul className={cn(panel, "grid grid-cols-1 overflow-hidden bg-card sm:grid-cols-2 lg:grid-cols-4")}>
          {cells.map((c, i) => (
            <li key={c.caption} className={cn("flex min-w-0 flex-col gap-6 border-border p-6 md:p-8", i > 0 && "border-t sm:border-t-0", i % 2 === 1 && "sm:border-l", i >= 2 && "sm:border-t lg:border-t-0", i === 2 && "lg:border-l")}>
              <div className="flex h-6 items-center">{c.chip}</div>
              <div className="text-4xl font-normal tracking-[-0.03em] md:text-5xl">
                {c.value === null ? <Skeleton className="h-11 w-32" /> : <CountUp value={c.value} format={c.format} delay={i * 90} />}
              </div>
              <p className="font-mono text-[0.6875rem] uppercase tracking-wide text-muted-foreground">{c.caption}</p>
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  );
}

function Steps({ steps }: { steps: { title: string; body: string }[] }) {
  return (
    <section aria-labelledby="steps-title" className="mt-24 md:mt-32">
      <Reveal className="text-center">
        <h2 id="steps-title" className={cn(h2, "mx-auto max-w-3xl")}>
          How a position works.
        </h2>
        <p className="mx-auto mt-5 max-w-xl text-sm text-muted-foreground md:text-base">A prediction-market price, with leverage on top. Four steps from the first click to the payout.</p>
        <Link href="/docs" className={cn(buttonClass({ variant: "secondary", size: "lg" }), "mt-8 rounded-xl")}>
          Read the docs
        </Link>
      </Reveal>
      <ol className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <Reveal as="li" key={s.title} delay={i * 80} className={cn(panel, "bg-card p-6")}>
            <p className="text-2xl font-normal tabular-nums text-muted-foreground">0{i + 1}</p>
            <h3 className="mt-2 text-xl font-normal tracking-[-0.015em]">{s.title}</h3>
            <p className="mt-4 text-sm text-muted-foreground">{s.body}</p>
          </Reveal>
        ))}
      </ol>
    </section>
  );
}

function Inspection({ programId, pausedReason }: { programId?: string; pausedReason: string | null }) {
  const cards = [
    {
      title: "One Solana program",
      body: "Positions, the LP pool and liquidations all live in one program, readable on the explorer.",
      link: programId ? (
        <a href={explorerAddress(programId)} target="_blank" rel="noreferrer" className={cn("link inline-flex items-center gap-1 rounded-sm font-mono text-xs", focusRing)}>
          {shortAddress(programId, 6)} <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
      ) : null,
    },
    {
      title: "Signed quotes",
      body: `Every trade uses a price signed by a dedicated key, and the signed quotes are public${pausedReason ? " (withheld for paused markets)" : ""}.`,
      link: (
        <a href={`${PRICE_URL}/signed-prices`} target="_blank" rel="noreferrer" className={cn("link inline-flex items-center gap-1 rounded-sm font-mono text-xs", focusRing)}>
          /signed-prices <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
      ),
    },
    {
      title: "Source order books",
      body: pausedReason
        ? "While trading is paused, market pages show no source prices or order books."
        : "Each market page links the raw order book behind its price, so you can check the mark yourself.",
      link: (
        <Link href="/market" className={cn("link inline-flex items-center gap-1 rounded-sm text-xs", focusRing)}>
          Browse markets <ArrowRight className="h-3 w-3" aria-hidden />
        </Link>
      ),
    },
  ];
  return (
    <section aria-labelledby="verify-title" className="mt-24 md:mt-32">
      <Reveal className="text-center">
        <MonoChip>Open to inspection</MonoChip>
        <div aria-hidden className="mx-auto mt-4 h-10 w-px bg-border-strong" />
        <h2 id="verify-title" className={cn(h2, "mx-auto mt-4 max-w-3xl")}>
          Every number can be checked.
        </h2>
      </Reveal>
      <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-3">
        {cards.map((c, i) => (
          <Reveal key={c.title} delay={i * 80} className={cn(panel, "flex flex-col gap-3 bg-card p-6")}>
            <h3 className="text-lg font-normal tracking-[-0.01em]">{c.title}</h3>
            <p className="text-sm text-muted-foreground">{c.body}</p>
            <div className="mt-auto pt-2">{c.link}</div>
          </Reveal>
        ))}
      </div>
      <Reveal delay={120} className="mt-4">
        <SettledOnDevnet />
      </Reveal>
    </section>
  );
}

function Closing() {
  return (
    <section aria-labelledby="cta-title" className={cn(panel, "relative isolate mt-24 overflow-hidden bg-card px-5 py-20 text-center md:mt-32 md:py-28")}>
      <DotTexture className="-z-10" />
      <Reveal>
        <h2 id="cta-title" className={cn(h2, "mx-auto max-w-3xl")}>
          Trade what happens next.
          <span className="block text-muted-foreground">Start on devnet in a minute.</span>
        </h2>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/market" className={cn(buttonClass({ size: "lg" }), "rounded-xl")}>
            Open markets <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
          <Link href="/faucet" className={cn(buttonClass({ variant: "outline", size: "lg" }), "rounded-xl")}>
            Get {COLLATERAL}
          </Link>
        </div>
        <p className="mt-6 font-mono text-xs text-subtle">No install needed: start with a burner wallet. Network fees and rent are paid for you.</p>
      </Reveal>
    </section>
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
  const pausedReason = cfg?.dataRights?.paused ? cfg.dataRights.reason : null;
  const retry = useCallback(() => void refetch(), [refetch]);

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
      title: "Watch the line",
      body: `If equity falls to ${maint}% of the position's value, it is liquidated${rule?.partial ? ": just enough closes to restore its health" : ""}. Add margin or close at the live price to stay clear.`,
    },
    {
      title: "Settle on the result",
      body: `Before the close, leveraged positions are cut to 1x. Every share then settles at 1 or 0 ${COLLATERAL} on the source's result.`,
    },
  ];

  return (
    <div className="pb-8">
      <Hero markets={markets} loading={isLoading} now={now} pausedReason={pausedReason} maxLev={maxLev} />
      <Paths markets={markets} now={now} maxLev={maxLev} />
      <Workflow
        markets={markets}
        isLoading={isLoading}
        error={error}
        retry={retry}
        now={now}
        pausedReason={pausedReason}
        facts={{ maxLev, maint, depth: cfg?.markNotionalUsd ?? 500, partial: !!rule?.partial }}
      />
      <Numbers />
      <Steps steps={steps} />
      <Inspection programId={cfg?.programId} pausedReason={pausedReason} />
      <Closing />
    </div>
  );
}
