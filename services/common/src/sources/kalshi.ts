import { SOURCE_KALSHI } from "@solpred/sdk";
import type { Level } from "../mark";
import { fetchJson } from "../util";
import type { HistoryPoint, SourceAdapter, SourceBooks, SourceMarketInfo, SourceStatus } from "./types";

type KalshiMarket = {
  ticker: string;
  event_ticker: string;
  title: string;
  subtitle?: string;
  yes_sub_title?: string;
  no_sub_title?: string;
  status: string;
  result?: string;
  close_time: string;
  can_close_early?: boolean;
  yes_bid_dollars?: string;
  yes_ask_dollars?: string;
};

type KalshiBook = {
  orderbook_fp?: { yes_dollars?: [string, string][] | null; no_dollars?: [string, string][] | null };
  orderbook?: { yes?: [number, number][] | null; no?: [number, number][] | null };
};

type Candle = {
  end_period_ts: number;
  yes_bid?: { close_dollars?: string };
  yes_ask?: { close_dollars?: string };
};

export function mapKalshiStatus(status: string, result?: string): { status: SourceStatus; result?: 0 | 1 } {
  switch (status) {
    case "active":
    case "open":
      return { status: "open" };
    case "initialized":
    case "unopened":
      return { status: "upcoming" };
    case "finalized":
    case "settled":
      if (result === "yes") return { status: "resolved", result: 0 };
      if (result === "no") return { status: "resolved", result: 1 };
      return { status: "voided" };
    case "closed":
    case "determined":
    case "disputed":
    case "amended":
      return { status: "closed" };
    default:
      return { status: "paused" };
  }
}

export function seriesOf(ticker: string): string {
  return ticker.split("-")[0] ?? ticker;
}

export function kalshiSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

export class KalshiAdapter implements SourceAdapter {
  readonly source = SOURCE_KALSHI;
  readonly name = "Kalshi";
  private readonly seriesTitles = new Map<string, string>();
  private readonly eventTitles = new Map<string, string>();

  constructor(private readonly baseUrl = "https://api.elections.kalshi.com/trade-api/v2") {}

  private async seriesTitle(series: string): Promise<string | undefined> {
    if (!this.seriesTitles.has(series)) {
      try {
        const { series: s } = await fetchJson<{ series: { title: string } }>(`${this.baseUrl}/series/${encodeURIComponent(series)}`);
        this.seriesTitles.set(series, s.title);
      } catch {
        return undefined;
      }
    }
    return this.seriesTitles.get(series);
  }

  private async eventTitle(eventTicker: string): Promise<string | undefined> {
    if (!this.eventTitles.has(eventTicker)) {
      try {
        const { event } = await fetchJson<{ event: { title: string } }>(`${this.baseUrl}/events/${encodeURIComponent(eventTicker)}?with_nested_markets=false`);
        this.eventTitles.set(eventTicker, event.title);
      } catch {
        return undefined;
      }
    }
    return this.eventTitles.get(eventTicker);
  }

  private async toInfo(m: KalshiMarket): Promise<SourceMarketInfo> {
    const { status, result } = mapKalshiStatus(m.status, m.result);
    const series = seriesOf(m.ticker);
    const [eventTitle, seriesTitle] = await Promise.all([this.eventTitle(m.event_ticker), this.seriesTitle(series)]);
    const url = seriesTitle
      ? `https://kalshi.com/markets/${series.toLowerCase()}/${kalshiSlug(seriesTitle)}/${m.event_ticker.toLowerCase()}`
      : `https://kalshi.com/markets/${series.toLowerCase()}`;
    return {
      source: this.source,
      sourceId: m.ticker,
      title: eventTitle ?? m.title,
      yesLabel: m.yes_sub_title || m.subtitle || "Yes",
      noLabel: m.no_sub_title ? `Not ${m.no_sub_title}` : "No",
      closeTime: Math.floor(Date.parse(m.close_time) / 1000),
      status,
      rawStatus: m.status,
      result,
      url,
      apiUrl: `${this.baseUrl}/markets/${encodeURIComponent(m.ticker)}/orderbook`,
      group: m.event_ticker,
      lastYesBid: m.yes_bid_dollars === undefined ? undefined : Number(m.yes_bid_dollars),
      lastYesAsk: m.yes_ask_dollars === undefined ? undefined : Number(m.yes_ask_dollars),
    };
  }

  async fetchMarket(ticker: string): Promise<SourceMarketInfo> {
    const { market } = await fetchJson<{ market: KalshiMarket }>(
      `${this.baseUrl}/markets/${encodeURIComponent(ticker)}`,
    );
    return this.toInfo(market);
  }

  async fetchBooks(ticker: string): Promise<SourceBooks> {
    const book = await fetchJson<KalshiBook>(
      `${this.baseUrl}/markets/${encodeURIComponent(ticker)}/orderbook`,
    );
    const fetchedAt = Date.now();
    if (book.orderbook_fp) {
      const conv = (rows?: [string, string][] | null): Level[] =>
        (rows ?? []).map(([p, q]) => ({ price: Number(p), size: Number(q) }));
      return { yes: conv(book.orderbook_fp.yes_dollars), no: conv(book.orderbook_fp.no_dollars), fetchedAt };
    }
    const conv = (rows?: [number, number][] | null): Level[] =>
      (rows ?? []).map(([c, q]) => ({ price: c / 100, size: q }));
    return { yes: conv(book.orderbook?.yes), no: conv(book.orderbook?.no), fetchedAt };
  }

  async fetchHistory(ticker: string, fromSecs: number, toSecs: number): Promise<HistoryPoint[]> {
    const qs = new URLSearchParams({ start_ts: String(fromSecs), end_ts: String(toSecs), period_interval: "1" });
    const { candlesticks } = await fetchJson<{ candlesticks: Candle[] }>(
      `${this.baseUrl}/series/${seriesOf(ticker)}/markets/${encodeURIComponent(ticker)}/candlesticks?${qs}`,
    );
    const num = (v?: string) => (v === undefined || v === null || v === "" ? null : Number(v));
    return candlesticks
      .map((c) => {
        const bid = num(c.yes_bid?.close_dollars);
        const ask = num(c.yes_ask?.close_dollars);
        return {
          t: c.end_period_ts * 1000,
          yes: bid !== null && bid > 0 ? bid : null,
          no: ask !== null && ask < 1 && ask > 0 ? Math.round((1 - ask) * 1e6) / 1e6 : null,
        };
      })
      .filter((p) => p.yes !== null || p.no !== null);
  }

  async listOpenMarkets(opts: { seriesTicker?: string; eventTicker?: string; limit?: number }): Promise<SourceMarketInfo[]> {
    const qs = new URLSearchParams({ status: "open", limit: String(opts.limit ?? 1000) });
    if (opts.seriesTicker) qs.set("series_ticker", opts.seriesTicker);
    if (opts.eventTicker) qs.set("event_ticker", opts.eventTicker);
    const { markets } = await fetchJson<{ markets: KalshiMarket[] }>(`${this.baseUrl}/markets?${qs}`);
    const out: SourceMarketInfo[] = [];
    for (const m of markets) out.push(await this.toInfo(m));
    return out;
  }
}
