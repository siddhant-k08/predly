import { sourceHold, sourcePaused, type DataRights } from "@solpred/common";
import { EventEmitter } from "node:events";
import type { Address } from "@solana/kit";
import {
  computeMarks,
  every,
  MarkGuard,
  type Env,
  type Logger,
  type OutcomeMark,
  type SourceAdapter,
  type SourceMarketInfo,
} from "@solpred/common";
import { fetchAllMarkets, MarketStatus, PRICE_SCALE, type Market, type SolanaRpc } from "@solpred/sdk";
import type { PriceHistory } from "./history";
import { BackfillQueue } from "./backfill";
import { finished, MarketInfoStore, needsInfo } from "./market-info";

export type MarkSnapshot = {
  yes: OutcomeMark;
  no: OutcomeMark;
  priceTs: number;
  fetchedAt: number;
};

export type MarketView = {
  address: Address;
  onchain: Market;
  info?: SourceMarketInfo;
  infoAt?: number;
  marks?: MarkSnapshot;
  guards?: { yes: MarkGuard; no: MarkGuard };
  error?: string;
};

async function mapLimit<T>(items: T[], limit: number, fn: (t: T) => Promise<void>) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const item = items[i++]!;
      await fn(item);
    }
  });
  await Promise.all(workers);
}

export class MarketTracker extends EventEmitter {
  readonly markets = new Map<string, MarketView>();
  private stops: (() => void)[] = [];
  private readonly backfills = new BackfillQueue(2);

  constructor(
    private readonly rpc: SolanaRpc,
    private readonly env: Env,
    private readonly sources: Map<number, SourceAdapter>,
    private readonly history: PriceHistory,
    private readonly log: Logger,
    private readonly rights?: DataRights,
    private readonly infoStore = new MarketInfoStore(),
  ) {
    super();
  }

  start() {
    this.stops.push(every(15_000, () => this.refreshMarkets(), this.log, "refreshMarkets"));
    this.stops.push(every(this.env.pollIntervalMs, () => this.pollPrices(), this.log, "pollPrices"));
  }

  stop() {
    this.stops.forEach((s) => s());
  }

  sourceNames(): string[] {
    return [...this.sources.values()].map((s) => s.name);
  }

  get(address: string): MarketView | undefined {
    return this.markets.get(address);
  }

  list(): MarketView[] {
    return [...this.markets.values()].sort((a, b) => Number(a.onchain.closeTs - b.onchain.closeTs));
  }

  async refreshMarkets(): Promise<void> {
    const accounts = await fetchAllMarkets(this.rpc, this.env.programId);
    const seen = new Set<string>();
    const due: { view: MarketView; adapter: SourceAdapter }[] = [];
    const now = Date.now();
    for (const acc of accounts) {
      const paused = sourcePaused(this.rights, acc.data.source);
      const adapter = paused ? undefined : this.sources.get(acc.data.source);
      if (!adapter && !paused) continue;
      seen.add(acc.address);
      const prev = this.markets.get(acc.address);
      const view: MarketView = prev ?? { address: acc.address, onchain: acc.data };
      view.onchain = acc.data;
      this.markets.set(acc.address, view);
      if (!adapter) continue;
      const kept = finished(acc.data.status) ? this.infoStore.get(acc.address) : undefined;
      if (kept) view.info = kept;
      if (!prev && adapter.fetchHistory && !finished(acc.data.status) && this.history.get(acc.address).length === 0) this.backfills.add(acc.address);
      if (needsInfo({ status: acc.data.status, info: view.info, infoAt: view.infoAt, kept: kept !== undefined }, now)) due.push({ view, adapter });
    }
    for (const key of [...this.markets.keys()]) if (!seen.has(key)) this.markets.delete(key);
    this.backfills.keepOnly(new Set([...this.markets.values()].filter((v) => !finished(v.onchain.status)).map((v) => v.address)));
    void this.backfills.run(
      (market) => this.backfillHistory(market),
      (market, e) => this.log.warn("history backfill failed; it is retried on a later pass", { market, err: e as Error, pausedForMs: this.backfills.pausedFor() }),
    );
    await mapLimit(due, 4, async ({ view, adapter }) => {
      try {
        const status = view.onchain.status;
        view.info = await adapter.fetchMarket(view.onchain.sourceId);
        view.infoAt = Date.now();
        if (finished(status)) this.infoStore.keep(view.address, view.info);
      } catch (e) {
        view.error = `metadata: ${(e as Error).message}`;
      }
    });
  }

  private async backfillHistory(market: string): Promise<void> {
    const view = this.markets.get(market);
    const adapter = view ? this.sources.get(view.onchain.source) : undefined;
    if (!view || !adapter?.fetchHistory) return;
    const now = Math.floor(Date.now() / 1000);
    const points = await adapter.fetchHistory(view.onchain.sourceId, now - 12 * 3600, now);
    const n = this.history.backfill(view.address, points);
    if (n) this.log.info("backfilled price history from source", { market: view.address, sourceId: view.onchain.sourceId, points: n });
  }

  private guardConfig() {
    return {
      samples: this.env.markSmoothingSamples,
      maxMove: BigInt(Math.round(this.env.maxMarkMove * Number(PRICE_SCALE))),
      resetAfterSecs: this.env.quoteTtlSecs,
    };
  }

  async pollPrices(): Promise<void> {
    const cfg = {
      notionalUsd: this.env.markNotionalUsd,
      maxSpread: this.env.maxSpread,
      minOpenPrice: this.env.minOpenPrice,
      maxOpenPrice: this.env.maxOpenPrice,
      maxMarkDiscount: this.env.maxMarkDiscount,
    };
    const open = [...this.markets.values()].filter((v) => v.onchain.status === MarketStatus.Active && !sourcePaused(this.rights, v.onchain.source));
    await mapLimit(open, 4, async (view) => {
      const adapter = this.sources.get(view.onchain.source);
      if (!adapter) {
        view.error = `no adapter for source ${view.onchain.source}`;
        return;
      }
      try {
        const books = await adapter.fetchBooks(view.onchain.sourceId);
        const [yes, no] = computeMarks(books.yes, books.no, cfg);
        const hold = sourceHold(view.info, adapter.name);
        if (hold) for (const side of [yes, no]) Object.assign(side, { openable: false, reason: hold });
        const guards = (view.guards ??= { yes: new MarkGuard(this.guardConfig()), no: new MarkGuard(this.guardConfig()) });
        yes.mark = guards.yes.update(yes.rawMark, books.fetchedAt);
        no.mark = guards.no.update(no.rawMark, books.fetchedAt);
        view.marks = { yes, no, priceTs: Math.floor(books.fetchedAt / 1000), fetchedAt: books.fetchedAt };
        if (view.error) this.log.info("source answering again", { market: view.address, sourceId: view.onchain.sourceId });
        view.error = undefined;
        this.history.record(view.address, books.fetchedAt, yes.mark, no.mark);
        this.emit("tick", view);
      } catch (e) {
        if (!view.error) {
          this.log.warn("source not answering", { market: view.address, sourceId: view.onchain.sourceId, err: (e as Error).message });
        }
        view.error = `books: ${(e as Error).message}`;
        this.log.debug("book fetch failed", { market: view.address, sourceId: view.onchain.sourceId, err: e as Error });
      }
    });
  }
}
