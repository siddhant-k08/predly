"use client";

import { ChevronDown, LineChart } from "lucide-react";
import { MarketCardGrid, MarketTable, unavailableReason } from "@/components/market-card";
import { Card, EmptyState, ErrorState, PageHeader, Skeleton } from "@/components/ui";
import { liquidationRule } from "@/lib/liquidation";
import { useMarkets, useNow, useServiceConfig } from "@/lib/hooks";
import { isTrading } from "@/lib/phase";
import type { ConfigParamsDto, MarketDto } from "@/lib/types";

const byClose = (a: MarketDto, b: MarketDto) => Number(a.closeTs) - Number(b.closeTs);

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
            close, leveraged positions are cut to 1x, and every position settles at $1 or $0.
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
  cards = false,
}: {
  id: string;
  title: string;
  note?: string;
  markets: MarketDto[];
  now: number;
  params?: ConfigParamsDto;
  cards?: boolean;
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
      {cards ? (
        <MarketCardGrid markets={markets} now={now} params={params} />
      ) : (
        <MarketTable markets={markets} now={now} params={params} caption={title} />
      )}
    </section>
  );
}

export default function MarketsPage() {
  const { data, isLoading, error, refetch } = useMarkets();
  const { data: cfg } = useServiceConfig();
  const now = useNow();
  const maxLev = cfg ? cfg.params.maxLeverageBps / 10_000 : null;
  const live = (data ?? []).filter((m) => isTrading(m)).sort(byClose);
  const open = live.filter((m) => !unavailableReason(m, now));
  const waiting = live.filter((m) => unavailableReason(m, now));
  const done = (data ?? []).filter((m) => !isTrading(m)).sort(byClose).reverse();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Markets"
        description={`Leveraged positions on live prediction markets${maxLev ? `, up to ${maxLev}x` : ""}. Every market settles on its source's result. Test funds on Solana devnet.`}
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

      {data && live.length > 0 && open.length === 0 && (
        <p className="border-l-2 border-warning bg-warning-soft px-4 py-3 text-sm">
          No market can be opened right now: every listed book is too thin or too wide. They open by themselves when the source book
          fills in.
        </p>
      )}

      <Group id="group-open" title="Tradable now" markets={open} now={now} params={cfg?.params} cards />
      <Group
        id="group-waiting"
        title="Not tradable right now"
        note={cfg ? `Needs $${cfg.markNotionalUsd} of bids and a spread up to ${Math.round(cfg.maxSpread * 100)}¢ on the source book` : undefined}
        markets={waiting}
        now={now}
        params={cfg?.params}
      />
      <Group id="group-done" title="Closed and resolved" markets={done} now={now} params={cfg?.params} />
    </div>
  );
}
