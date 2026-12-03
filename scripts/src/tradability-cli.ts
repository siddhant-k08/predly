import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { computeMarks, fetchJson, getEnv, KalshiAdapter, reduceOnlyLeadSecs, sleep, type ReduceOnlyLeads, type SourceMarketInfo } from "@solpred/common";
import {
  pickUsuallyTradable,
  REASON_KINDS,
  scoreCandidate,
  summarize,
  type BookSample,
  type MarketSample,
  type SideSample,
  type Snapshot,
} from "./tradability";

const MIN_TRADING_SECS = 15 * 60;
const LIST_MIN_PRICE = 0.1;
const LIST_MAX_PRICE = 0.9;
const MAX_CANDIDATES = 8;

type SideDto = { openable: boolean; reason: string | null } | null;
type MarketDto = { sourceId: string; status: string; reduceOnlyTs: string; stale?: boolean; yes: SideDto; no: SideDto };

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

function sideOf(dto: SideDto, stale: boolean): SideSample {
  if (stale) return { openable: false, reason: "stale price" };
  return dto ? { openable: dto.openable, reason: dto.reason } : { openable: false, reason: "no price" };
}

export function toSnapshot(markets: MarketDto[], nowMs: number): Snapshot {
  const live = markets.filter((m) => m.status === "Active" && Number(m.reduceOnlyTs) * 1000 > nowMs);
  const samples: MarketSample[] = live.map((m) => ({ sourceId: m.sourceId, yes: sideOf(m.yes, !!m.stale), no: sideOf(m.no, !!m.stale) }));
  return { t: nowMs, markets: samples };
}

async function record(url: string, everySecs: number, out: string): Promise<void> {
  mkdirSync(path.dirname(out), { recursive: true });
  console.log(`recording ${url}/markets every ${everySecs}s to ${out}`);
  for (;;) {
    const started = Date.now();
    try {
      const markets = await fetchJson<MarketDto[]>(`${url}/markets`, { retries: 2, timeoutMs: 10_000 });
      appendFileSync(out, `${JSON.stringify(toSnapshot(markets, Date.now()))}\n`);
    } catch (e) {
      console.warn(`read failed: ${(e as Error).message}`);
    }
    await sleep(Math.max(0, everySecs * 1000 - (Date.now() - started)));
  }
}

function report(file: string, hours: number, target: number): void {
  if (!existsSync(file)) throw new Error(`no recording at ${file}`);
  const since = hours > 0 ? Date.now() - hours * 3_600_000 : 0;
  const snaps = readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Snapshot)
    .filter((s) => s.t >= since);
  const r = summarize(snaps, target);
  if (r.snapshots === 0) {
    console.log("no snapshots with live markets in the window");
    return;
  }
  const span = ((r.toMs! - r.fromMs!) / 3_600_000).toFixed(1);
  console.log(`${new Date(r.fromMs!).toISOString()} to ${new Date(r.toMs!).toISOString()} (${span} h, ${r.snapshots} snapshots)`);
  console.log(
    `live markets with a tradable side: mean ${pct(r.meanShareAnySide)}, lowest ${pct(r.minShareAnySide)}; at or above ${pct(target)} for ${pct(r.shareOfTimeAtLeast)} of the time`,
  );
  console.log("series         samples  any side  both sides  why sides were closed");
  for (const s of r.series) {
    const why = REASON_KINDS.filter((k) => s.reasons[k] > 0)
      .sort((a, b) => s.reasons[b] - s.reasons[a])
      .map((k) => `${k} ${s.reasons[k]}`)
      .join(", ");
    console.log(`${s.series.padEnd(14)} ${String(s.marketSamples).padStart(7)}  ${pct(s.anySide).padStart(8)}  ${pct(s.bothSides).padStart(10)}  ${why}`);
  }
}

function inListingRange(m: SourceMarketInfo): boolean {
  if (m.lastYesBid === undefined || m.lastYesAsk === undefined) return false;
  const mid = (m.lastYesBid + m.lastYesAsk) / 2;
  return mid >= LIST_MIN_PRICE && mid <= LIST_MAX_PRICE;
}

async function soonestCandidates(k: KalshiAdapter, series: string, leads: ReduceOnlyLeads): Promise<SourceMarketInfo[]> {
  const now = Date.now() / 1000;
  const open = (await k.listOpenMarkets({ seriesTicker: series })).filter(
    (m) => m.status === "open" && m.closeTime - reduceOnlyLeadSecs(m.sourceId, leads) - now >= MIN_TRADING_SECS,
  );
  if (open.length === 0) return [];
  const first = Math.min(...open.map((m) => m.closeTime));
  const mid = (m: SourceMarketInfo) => ((m.lastYesBid ?? 0) + (m.lastYesAsk ?? 1)) / 2;
  return open
    .filter((m) => m.closeTime === first && inListingRange(m))
    .sort((a, b) => Math.abs(mid(a) - 0.5) - Math.abs(mid(b) - 0.5))
    .slice(0, MAX_CANDIDATES);
}

async function candidates(spec: string, polls: number, everySecs: number, threshold: number): Promise<void> {
  const env = getEnv();
  const k = new KalshiAdapter(env.kalshiApiUrl);
  const leads: ReduceOnlyLeads = { reduceOnlyShortSecs: env.reduceOnlyShortSecs, reduceOnlyLongSecs: env.reduceOnlyLongSecs };
  const cfg = {
    notionalUsd: env.markNotionalUsd,
    maxSpread: env.maxSpread,
    minOpenPrice: env.minOpenPrice,
    maxOpenPrice: env.maxOpenPrice,
    maxMarkDiscount: env.maxMarkDiscount,
  };
  const wanted = spec.split(",").map((p) => p.trim()).filter(Boolean).map((p) => {
    const [series, count] = p.split(":");
    return { series: series!, count: Number(count ?? 1) };
  });
  const pool = new Map<string, SourceMarketInfo[]>();
  for (const w of wanted) {
    try {
      pool.set(w.series, await soonestCandidates(k, w.series, leads));
    } catch (e) {
      console.warn(`${w.series}: could not list (${(e as Error).message})`);
      pool.set(w.series, []);
    }
  }
  const samples = new Map<string, BookSample[]>();
  for (let poll = 0; poll < polls; poll++) {
    const started = Date.now();
    for (const list of pool.values()) {
      for (const info of list) {
        try {
          const books = await k.fetchBooks(info.sourceId);
          const [yes, no] = computeMarks(books.yes, books.no, cfg);
          const mid = yes.bestBid !== null && yes.bestAsk !== null ? (yes.bestBid + yes.bestAsk) / 2 : yes.mark !== null ? Number(yes.mark) / 1e6 : null;
          const s: BookSample = { yes: { openable: yes.openable, reason: yes.reason }, no: { openable: no.openable, reason: no.reason }, mid };
          samples.set(info.sourceId, [...(samples.get(info.sourceId) ?? []), s]);
        } catch (e) {
          console.warn(`${info.sourceId}: book read failed (${(e as Error).message})`);
        }
      }
    }
    if (poll < polls - 1) await sleep(Math.max(0, everySecs * 1000 - (Date.now() - started)));
  }
  console.log(`threshold: a side opens in at least ${pct(threshold)} of ${polls} polls, ${everySecs}s apart`);
  for (const w of wanted) {
    const list = pool.get(w.series) ?? [];
    const scores = list.map((info) => scoreCandidate(info.sourceId, samples.get(info.sourceId) ?? []));
    const { picked, skipped } = pickUsuallyTradable(scores, w.count, threshold);
    console.log(`\n${w.series} (wants ${w.count}): ${list.length} candidates, ${picked.length} usually tradable`);
    const chosen = new Set(picked.map((p) => p.sourceId));
    for (const s of scores) {
      const tag = chosen.has(s.sourceId) ? "LIST" : skipped.includes(s) ? "skip" : "    ";
      const mid = s.mid === null ? "  -  " : `${(s.mid * 100).toFixed(0).padStart(3)}c`;
      console.log(`  ${tag} ${s.sourceId.padEnd(34)} mid ${mid}  any ${pct(s.anySide).padStart(4)}  both ${pct(s.bothSides).padStart(4)}${s.topReason ? `  mostly ${s.topReason}` : ""}`);
    }
  }
}

async function main() {
  const cmd = process.argv[2];
  const env = getEnv();
  if (cmd === "record") {
    await record(arg("url", env.priceServiceUrl), Number(arg("every", "30")), arg("out", "logs/tradability.jsonl"));
  } else if (cmd === "report") {
    report(arg("in", "logs/tradability.jsonl"), Number(arg("hours", "24")), Number(arg("target", "0.7")));
  } else if (cmd === "candidates") {
    await candidates(arg("series", env.autoListSeries), Number(arg("polls", "6")), Number(arg("every", "10")), Number(arg("threshold", "0.8")));
  } else {
    console.log("usage: tradability record [--url U --every S --out F] | report [--in F --hours H --target T] | candidates [--series S --polls N --every S --threshold T]");
    process.exitCode = 1;
  }
}

if (process.argv[1]?.endsWith("tradability-cli.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
