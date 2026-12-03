"use client";

import { ChevronDown, LineChart } from "lucide-react";
import { useState } from "react";
import { MarketCardGrid, MarketTable } from "@/components/market-card";
import { Card, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui";
import { liquidationRule } from "@/lib/liquidation";
import { useMarkets, useNow, useServiceConfig } from "@/lib/hooks";
import { isTrading } from "@/lib/phase";
import { nextFails, steadySide, type Fails } from "@/lib/steady";
import type { ConfigParamsDto, MarketDto } from "@/lib/types";

const byClose = (a: MarketDto, b: MarketDto) => Number(a.closeTs) - Number(b.closeTs) || a.address.localeCompare(b.address);
const NO_FAILS: Fails = new Map();

function useSteadyFails(markets: MarketDto[] | undefined, updatedAt: number): Fails {
  const [track, setTrack] = useState<{ at: number; fails: Fails | null }>({ at: 0, fails: null });
  if (markets && updatedAt !== track.at) setTrack({ at: updatedAt, fails: nextFails(track.fails, markets, Date.now() / 1000) });
  return track.fails ?? NO_FAILS;
}

function HowItWorks({ params, depthUsd, maxSpread }: { params?: ConfigParamsDto; depthUsd?: number; maxSpread?: number }) {
  const maxLev = params ? params.maxLeverageBps / 10_000 : 4;
  const maint = params ? params.maintMarginBps / 100 : 20;
  return (
    <details className="group border border-border bg-card">
      <summary className="flex h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm font-medium transition-colors duration-150 ease-out-quart hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        How trading works
        <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 ease-out-quart group-open:rotate-180" aria-hidden />
      </summary>
      <div className="grid gap-px border-t border-border bg-border md:grid-cols-3">
        <div className="bg-card p-4">
          <p className="eyebrow">Prices</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Each side is priced from the source&apos;s live order book: the average price to sell ${depthUsd ?? 500} into its bids. A side
            with less depth than that, or a spread wider than {Math.round((maxSpread ?? 0.04) * 100)}¢, can&apos;t be opened.
          </p>
        </div>
        <div className="bg-card p-4">
          <p className="eyebrow">Leverage</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Up to {maxLev}x, with more margin needed in a market&apos;s last day and last hour. An LP pool takes the other side of every
            trade.
          </p>
        </div>
        <div className="bg-card p-4">
          <p className="eyebrow">Liquidation</p>
          <p className="mt-2 text-sm text-muted-foreground">
            When a position&apos;s equity falls to {maint}% of its value, {params ? liquidationRule(params).text : "it is liquidated."} Before the
            close, leveraged positions are cut to 1x, and every share settles at 1 or 0 devnet test USDC.
          </p>
        </div>
      </div>
    </details>
  );
}

function Group({
  id,
  title,
  note,
  markets,
  now,
  params,
  fails,
}: {
  id: string;
  title: string;
  note?: string;
  markets: MarketDto[];
  now: number;
  params?: ConfigParamsDto;
  fails?: Fails;
}) {
  if (markets.length === 0) return null;
  return (
    <section aria-labelledby={id} className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id={id} className="eyebrow">
          {title} <span className="text-subtle">· {markets.length}</span>
        </h2>
        {note && <p className="text-xs text-subtle">{note}</p>}
      </div>
      {fails ? (
        <MarketCardGrid markets={markets} now={now} params={params} fails={fails} />
      ) : (
        <MarketTable markets={markets} now={now} params={params} caption={title} />
      )}
    </section>
  );
}

export default function MarketsPage() {
  const { data, isLoading, error, refetch, dataUpdatedAt } = useMarkets();
  const { data: cfg } = useServiceConfig();
  const now = useNow();
  const maxLev = cfg ? cfg.params.maxLeverageBps / 10_000 : null;
  const fails = useSteadyFails(data, dataUpdatedAt);
  const live = (data ?? []).filter((m) => isTrading(m)).sort(byClose);
  const anyOpen = live.some((m) => steadySide(fails, m, "yes", now).open || steadySide(fails, m, "no", now).open);
  const done = (data ?? []).filter((m) => !isTrading(m)).sort(byClose).reverse();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Markets"
        description={`Leveraged positions on live prediction markets${maxLev ? `, up to ${maxLev}x` : ""}. Every market settles on its source's result. Collateral is devnet test USDC on Solana devnet.`}
      />

      <HowItWorks params={cfg?.params} depthUsd={cfg?.markNotionalUsd} maxSpread={cfg?.maxSpread} />

      {isLoading && (
        <div className="border border-border bg-card">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between gap-6 border-b border-border px-4 py-4 last:border-0">
              <div className="w-1/2 space-y-2">
                <Skeleton className="h-4 w-4/5" />
                <Skeleton className="h-3 w-1/2" />
              </div>
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
        </div>
      )}

      {error && <ErrorState title="Couldn't load markets" error={error} onRetry={() => refetch()} />}

      {data && data.length === 0 && (
        <Card>
          <EmptyState
            icon={<LineChart className="h-6 w-6" aria-hidden />}
            title="No markets listed yet"
            body="Markets appear here as the market sync lists them from the source."
          />
        </Card>
      )}

      {data && live.length > 0 && !anyOpen && !cfg?.dataRights?.paused && (
        <p className="border-l-2 border-warning bg-warning-soft px-4 py-3 text-sm">
          No market can be opened right now: every listed book is too thin or too wide. They open by themselves when the source book
          fills in.
        </p>
      )}

      <Group
        id="group-live"
        title="Live markets"
        note={cfg ? `A side opens with $${cfg.markNotionalUsd} of bids and a spread up to ${Math.round(cfg.maxSpread * 100)}¢ on the source book` : undefined}
        markets={live}
        now={now}
        params={cfg?.params}
        fails={fails}
      />
      <Group id="group-done" title="Closed and resolved" markets={done} now={now} params={cfg?.params} />
    </div>
  );
}
