"use client";

import { LineChart } from "lucide-react";
import { MarketCard } from "@/components/market-card";
import { Card, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { useMarkets, useNow, useServiceConfig } from "@/lib/hooks";
import { isTrading } from "@/lib/phase";
import { liquidationRule } from "@/lib/liquidation";

export default function MarketsPage() {
  const { data, isLoading, error, refetch } = useMarkets();
  const { data: cfg } = useServiceConfig();
  const now = useNow();
  const maxLev = cfg ? cfg.params.maxLeverageBps / 10_000 : null;
  const maint = cfg ? cfg.params.maintMarginBps / 100 : null;
  const sources = cfg?.sources?.length ? cfg.sources.join(" and ") : "the source";
  const live = data?.filter((m) => isTrading(m)) ?? [];
  const done = data?.filter((m) => !isTrading(m)) ?? [];

  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">
          Trade live prediction markets with {maxLev ? `up to ${maxLev}x` : "leverage"}
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Prices come live from {sources}&apos;s order books and markets resolve with {sources}&apos;s results. A
          liquidity pool takes the other side of every trade. If what a position is worth to you falls to{" "}
          {maint ?? "the maintenance"}% of its value, it is liquidated:{" "}
          {cfg ? liquidationRule(cfg.params).text : "it closes."}
        </p>
      </section>

      {isLoading && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i} className="space-y-4 p-4">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-5 w-4/5" />
              <div className="grid grid-cols-2 gap-2">
                <Skeleton className="h-14" />
                <Skeleton className="h-14" />
              </div>
              <Skeleton className="h-3 w-1/2" />
            </Card>
          ))}
        </div>
      )}

      {error && <ErrorState title="Couldn't load markets" error={error} onRetry={() => refetch()} />}

      {data && data.length === 0 && (
        <Card>
          <EmptyState
            icon={<LineChart className="h-10 w-10" aria-hidden />}
            title="No markets listed yet"
            body="Live markets appear here as the market sync lists them from the source (pnpm --filter @solpred/scripts list-markets auto)."
          />
        </Card>
      )}

      {live.length > 0 && (
        <section aria-labelledby="live" className="space-y-3">
          <h2 id="live" className="text-xl font-semibold">Live markets</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {live.map((m) => (
              <MarketCard key={m.address} m={m} now={now} params={cfg?.params} />
            ))}
          </div>
        </section>
      )}

      {done.length > 0 && (
        <section aria-labelledby="done" className="space-y-3">
          <h2 id="done" className="text-xl font-semibold">Closed and resolved</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {done.map((m) => (
              <MarketCard key={m.address} m={m} now={now} params={cfg?.params} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
