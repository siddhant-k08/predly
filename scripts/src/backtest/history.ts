import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fetchJson, sleep } from "@solpred/common";

const API = process.env.KALSHI_API_URL ?? "https://api.elections.kalshi.com/trade-api/v2";
export const CACHE_DIR = path.resolve(process.cwd(), process.cwd().endsWith("scripts") ? ".." : ".", "data/backtest");

export type Kind = "hourly" | "monthly" | "cpi" | "gas";
export type SeriesSpec = { series: string; kind: Kind; lookbackDays: number; perEvent: number; periodSecs: 60 | 3600 };

export const SERIES: SeriesSpec[] = [
  { series: "KXBTCD", kind: "hourly", lookbackDays: 5, perEvent: 2, periodSecs: 60 },
  { series: "KXETHD", kind: "hourly", lookbackDays: 5, perEvent: 2, periodSecs: 60 },
  { series: "KXSOLD", kind: "hourly", lookbackDays: 5, perEvent: 2, periodSecs: 60 },
  { series: "KXBTCMAXMON", kind: "monthly", lookbackDays: 200, perEvent: 3, periodSecs: 3600 },
  { series: "KXBTCMINMON", kind: "monthly", lookbackDays: 200, perEvent: 3, periodSecs: 3600 },
  { series: "KXETHMAXMON", kind: "monthly", lookbackDays: 200, perEvent: 3, periodSecs: 3600 },
  { series: "KXETHMINMON", kind: "monthly", lookbackDays: 200, perEvent: 3, periodSecs: 3600 },
  { series: "KXCPIYOY", kind: "cpi", lookbackDays: 400, perEvent: 3, periodSecs: 3600 },
  { series: "KXAAAGASM", kind: "gas", lookbackDays: 200, perEvent: 3, periodSecs: 3600 },
];

export type Bar = {
  t: number;
  bid: { o: number; h: number; l: number; c: number } | null;
  ask: { o: number; h: number; l: number; c: number } | null;
};

export type MarketHistory = {
  ticker: string;
  series: string;
  event: string;
  kind: Kind;
  openTs: number;
  closeTs: number;
  result: 0 | 1;
  periodSecs: number;
  volume: number;
  bars: Bar[];
};

type ApiMarket = {
  ticker: string;
  event_ticker: string;
  open_time: string;
  close_time: string;
  result?: string;
  status?: string;
  volume_fp?: string;
  volume?: number;
};

const ts = (iso: string) => Math.floor(Date.parse(iso) / 1000);
const num = (v: unknown) => (v === undefined || v === null || v === "" ? NaN : Number(v));

function ohlc(side: Record<string, unknown> | undefined) {
  if (!side) return null;
  const o = num(side.open_dollars), h = num(side.high_dollars), l = num(side.low_dollars), c = num(side.close_dollars);
  if (![o, h, l, c].every(Number.isFinite)) return null;
  return { o, h, l, c };
}

async function settledMarkets(spec: SeriesSpec): Promise<ApiMarket[]> {
  const out: ApiMarket[] = [];
  const now = Math.floor(Date.now() / 1000);
  let cursor = "";
  for (let page = 0; page < 200; page++) {
    const q = `series_ticker=${spec.series}&status=settled&min_close_ts=${now - spec.lookbackDays * 86_400}&max_close_ts=${now}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const res = await fetchJson<{ markets: ApiMarket[]; cursor?: string }>(`${API}/markets?${q}`, { retries: 6, timeoutMs: 30_000 });
    out.push(...res.markets);
    if (!res.cursor || res.markets.length === 0) break;
    cursor = res.cursor;
    await sleep(250);
  }
  return out;
}

async function candles(spec: SeriesSpec, m: ApiMarket): Promise<Bar[]> {
  const bars: Bar[] = [];
  const start = ts(m.open_time), end = ts(m.close_time);
  const span = spec.periodSecs * 4_000;
  for (let from = start; from < end; from += span) {
    const to = Math.min(end, from + span);
    const url = `${API}/series/${spec.series}/markets/${m.ticker}/candlesticks?start_ts=${from}&end_ts=${to}&period_interval=${spec.periodSecs / 60}`;
    const res = await fetchJson<{ candlesticks: Record<string, any>[] }>(url, { retries: 6, timeoutMs: 30_000 });
    for (const c of res.candlesticks ?? []) bars.push({ t: c.end_period_ts, bid: ohlc(c.yes_bid), ask: ohlc(c.yes_ask) });
    await sleep(200);
  }
  return bars.sort((a, b) => a.t - b.t);
}

function cachePath(ticker: string) {
  return path.join(CACHE_DIR, "markets", `${ticker}.json`);
}

export type Trade = { t: number; yes: number; count: number; taker: string };

const tradesPath = (ticker: string) => path.join(CACHE_DIR, "trades", `${ticker}.json`);

async function tradesFor(ticker: string, minTs: number, maxTs: number, maxPages = 30): Promise<Trade[]> {
  const out: Trade[] = [];
  let cursor = "";
  for (let page = 0; page < maxPages; page++) {
    const q = `ticker=${ticker}&min_ts=${minTs}&max_ts=${maxTs}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const res = await fetchJson<{ trades: Record<string, any>[]; cursor?: string }>(`${API}/markets/trades?${q}`, { retries: 6, timeoutMs: 30_000 });
    for (const x of res.trades ?? []) {
      out.push({ t: ts(x.created_time), yes: num(x.yes_price_dollars), count: num(x.count_fp ?? x.count), taker: String(x.taker_side) });
    }
    if (!res.cursor || (res.trades ?? []).length === 0) break;
    cursor = res.cursor;
    await sleep(200);
  }
  return out.filter((x) => Number.isFinite(x.yes)).sort((a, b) => a.t - b.t);
}

export function loadTrades(): Map<string, Trade[]> {
  const dir = path.join(CACHE_DIR, "trades");
  const out = new Map<string, Trade[]>();
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    out.set(f.replace(/\.json$/, ""), JSON.parse(readFileSync(path.join(dir, f), "utf8")) as Trade[]);
  }
  return out;
}

async function fetchTrades(hourlySample = 240) {
  mkdirSync(path.join(CACHE_DIR, "trades"), { recursive: true });
  const hs = loadHistory();
  const hourly = hs.filter((h) => h.kind === "hourly").sort((a, b) => b.closeTs - a.closeTs).slice(0, hourlySample);
  const picks = [...hourly, ...hs.filter((h) => h.kind !== "hourly")];
  let fetched = 0, cached = 0, failed = 0;
  for (const h of picks) {
    if (existsSync(tradesPath(h.ticker))) { cached++; continue; }
    try {
      const trades = await tradesFor(h.ticker, h.openTs, h.closeTs);
      writeFileSync(tradesPath(h.ticker), JSON.stringify(trades));
      fetched++;
      if (fetched % 25 === 0) console.log(`  ${fetched} fetched (${h.ticker}: ${trades.length} trades)`);
    } catch (e) {
      failed++;
      console.error(`  ${h.ticker}: ${(e as Error).message}`);
    }
  }
  console.log(`trades: ${fetched} fetched, ${cached} already cached, ${failed} failed, of ${picks.length}`);
}

export function loadHistory(): MarketHistory[] {
  const dir = path.join(CACHE_DIR, "markets");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")) as MarketHistory);
}

async function main() {
  mkdirSync(path.join(CACHE_DIR, "markets"), { recursive: true });
  let fetched = 0, cached = 0, skipped = 0;
  for (const spec of SERIES) {
    const all = await settledMarkets(spec);
    const byEvent = new Map<string, ApiMarket[]>();
    for (const m of all) {
      if (m.result !== "yes" && m.result !== "no") continue;
      const dur = ts(m.close_time) - ts(m.open_time);
      if (spec.kind === "hourly" && dur > 2 * 3_600) continue;
      const list = byEvent.get(m.event_ticker) ?? [];
      list.push(m);
      byEvent.set(m.event_ticker, list);
    }
    const picks = [...byEvent.values()].flatMap((ms) =>
      ms.sort((a, b) => num(b.volume_fp ?? b.volume) - num(a.volume_fp ?? a.volume)).slice(0, spec.perEvent),
    );
    console.log(`${spec.series}: ${all.length} settled markets, ${byEvent.size} events, ${picks.length} strikes picked`);
    for (const m of picks) {
      if (existsSync(cachePath(m.ticker))) { cached++; continue; }
      try {
        const bars = await candles(spec, m);
        if (bars.length < 3) { skipped++; continue; }
        const h: MarketHistory = {
          ticker: m.ticker, series: spec.series, event: m.event_ticker, kind: spec.kind,
          openTs: ts(m.open_time), closeTs: ts(m.close_time), result: m.result === "yes" ? 0 : 1,
          periodSecs: spec.periodSecs, volume: num(m.volume_fp ?? m.volume) || 0, bars,
        };
        writeFileSync(cachePath(m.ticker), JSON.stringify(h));
        fetched++;
      } catch (e) {
        skipped++;
        console.error(`  ${m.ticker}: ${(e as Error).message}`);
      }
    }
  }
  console.log(`done: ${fetched} fetched, ${cached} already cached, ${skipped} skipped`);
}

if (process.argv[1]?.endsWith("history.ts")) {
  (process.argv[2] === "trades" ? fetchTrades() : main()).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
