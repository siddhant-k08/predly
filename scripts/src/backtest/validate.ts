import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CACHE_DIR, loadHistory, loadTrades, type Kind, type MarketHistory, type Trade } from "./history";
import { PROVISIONAL, replay, type RuleSet, type Summary } from "./replay";
import { due, floorFor, openPosition, type RiskParams } from "./sim";

const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
const usd = (x: number) => x.toFixed(3);
const perK = (x: number) => `$${(x * 1000).toFixed(2)}`;
const LONGER: Kind[] = ["monthly", "cpi", "gas"];

function group(rows: Summary[], kinds: Kind[], leverage: number) {
  const rs = rows.filter((r) => kinds.includes(r.kind) && r.leverage === leverage);
  const trials = rs.reduce((s, r) => s + r.trials, 0);
  const opened = rs.reduce((s, r) => s + r.opened, 0) || 1;
  const liquidated = rs.reduce((s, r) => s + r.liquidated, 0);
  const w = (f: (r: Summary) => number) => rs.reduce((s, r) => s + f(r) * r.opened, 0) / opened;
  const wl = (f: (r: Summary) => number) => rs.reduce((s, r) => s + f(r) * r.liquidated, 0) / (liquidated || 1);
  return {
    trials,
    refused: rs.reduce((s, r) => s + r.refused, 0) / (trials || 1),
    liquidated: liquidated / opened,
    stepsPerLiquidated: rs.reduce((s, r) => s + r.partialSteps + r.fullLiquidations, 0) / (liquidated || 1),
    partialStepsPerLiquidated: rs.reduce((s, r) => s + r.partialSteps, 0) / (liquidated || 1),
    fullShare: rs.reduce((s, r) => s + r.fullLiquidations, 0) / (rs.reduce((s, r) => s + r.partialSteps + r.fullLiquidations, 0) || 1),
    cuts: rs.reduce((s, r) => s + r.cuts, 0) / opened,
    returned: w((r) => r.returned),
    winners: w((r) => r.winnersReturned),
    losers: w((r) => r.losersReturned),
    liqReturned: wl((r) => r.liquidatedReturned),
    badDebt: w((r) => r.badDebt),
    badDebtPositions: w((r) => r.withBadDebt),
    penalties: w((r) => r.penalties),
    pool: w((r) => r.pool),
  };
}

type Variant = { label: string; rules: RuleSet };
const variant = (label: string, risk: Partial<RiskParams>, reduceOnly: Partial<Record<Kind, number>> = {}): Variant => ({
  label,
  rules: {
    ...PROVISIONAL,
    name: label,
    risk: { ...PROVISIONAL.risk, ...risk },
    reduceOnlySecs: { ...PROVISIONAL.reduceOnlySecs, ...reduceOnly },
  },
});

function table(
  hs: MarketHistory[],
  variants: Variant[],
  kinds: Kind[],
  cols: [string, (g: ReturnType<typeof group>) => string][],
  leverages = [2, 4],
  raw: Record<string, unknown>,
  key: string,
): string[] {
  const head = `| Option | ${leverages.flatMap((l) => cols.map(([c]) => `${l}x ${c}`)).join(" | ")} |`;
  const lines = [head, `| --- | ${leverages.flatMap(() => cols.map(() => "---")).join(" | ")} |`];
  const store: Record<string, unknown> = {};
  for (const v of variants) {
    const rows = replay(hs, v.rules);
    store[v.label] = rows;
    lines.push(
      `| ${v.label} | ${leverages
        .flatMap((l) => {
          const g = group(rows, kinds, l);
          return g.refused > 0.999 ? cols.map(() => "all refused") : cols.map(([, f]) => f(g));
        })
        .join(" | ")} |`,
    );
  }
  raw[key] = store;
  return lines;
}

function maxOpen(e: number, risk: RiskParams): number {
  let best = 0;
  for (const l of [1, 1.5, 2, 2.5, 3, 3.5, 4]) {
    const p = openPosition(e, l, risk.openFeeBps ?? 0);
    const floor = floorFor(p, risk);
    if (l === 1 || !due(p, e, risk.maint, floor)) best = l;
  }
  return best;
}

const bucket = (ttc: number) => (ttc > 15 * 60 ? 0 : ttc > 5 * 60 ? 1 : 2);
export const BUCKETS = ["over 15 min to close", "15 to 5 min", "last 5 min (reduce-only)"];

function tradeMoves(hs: MarketHistory[], trades: Map<string, Trade[]>, windowSecs: number) {
  const byTicker = new Map(hs.map((h) => [h.ticker, h]));
  const moves: number[][] = [[], [], []];
  let markets = 0;
  for (const [ticker, all] of trades) {
    const h = byTicker.get(ticker);
    const perSecond = new Map<number, Trade>();
    for (const x of all) if (x.taker === "no") perSecond.set(x.t, x);
    const ts = [...perSecond.values()].sort((a, b) => a.t - b.t);
    if (!h || h.kind !== "hourly" || ts.length < 20) continue;
    markets++;
    let j = 0;
    for (let i = 0; i < ts.length; i++) {
      const t0 = ts[i]!.t;
      while (j + 1 < ts.length && ts[j + 1]!.t <= t0 + windowSecs) j++;
      if (j <= i) continue;
      moves[bucket(h.closeTs - t0)]!.push(Math.abs(ts[j]!.yes - ts[i]!.yes));
    }
  }
  const q = (xs: number[], p: number) => {
    if (!xs.length) return NaN;
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
  };
  const share = (xs: number[], c: number) => (xs.length ? xs.filter((x) => x > c).length / xs.length : NaN);
  return { markets, moves, q, share };
}

function candleMoves(hs: MarketHistory[], windowSecs: number) {
  const out: number[][] = [[], [], []];
  for (const h of hs.filter((x) => x.kind === "hourly")) {
    for (const b of h.bars) if (b.bid) out[bucket(h.closeTs - b.t)]!.push((Math.abs(b.bid.o - b.bid.c) * windowSecs) / 60);
  }
  return out;
}

async function devnetSettling(dbPath: string | undefined) {
  if (!dbPath || !existsSync(dbPath)) return null;
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const rows = db
    .prepare(
      `with r as (select market, cast(json_extract(data,'$.ts') as integer) as rts from events where name='MarketResolved'),
       s as (select market, count(*) as n, max(cast(json_extract(data,'$.ts') as integer)) as last_ts from events where name='PositionSettled' group by market)
       select r.market as market, coalesce(s.n, 0) as n, coalesce(s.last_ts - r.rts, -1) as secs from r left join s on s.market = r.market`,
    )
    .all() as { market: string; n: number; secs: number }[];
  db.close();
  return rows;
}

async function main() {
  const i = process.argv.indexOf("--devnet-db");
  const devnetDb = i >= 0 ? process.argv[i + 1] : undefined;
  const hs = loadHistory();
  if (!hs.length) throw new Error("no cached history: run backtest:fetch first");
  const trades = loadTrades();
  const raw: Record<string, unknown> = {};
  const lines: string[] = [];
  const out = (s = "") => lines.push(s);

  out("## Data");
  out("");
  out("| Market type | Markets | Candle periods | Period | With trade prints |");
  out("| --- | --- | --- | --- | --- |");
  for (const k of ["hourly", "monthly", "cpi", "gas"] as Kind[]) {
    const m = hs.filter((h) => h.kind === k);
    if (!m.length) continue;
    const withTrades = m.filter((h) => trades.has(h.ticker));
    const prints = withTrades.reduce((s, h) => s + trades.get(h.ticker)!.length, 0);
    out(`| ${k} | ${m.length} | ${m.reduce((s, h) => s + h.bars.length, 0)} | ${m[0]!.periodSecs === 60 ? "1 min" : "1 h"} | ${withTrades.length} (${prints} prints) |`);
  }
  out("");

  const base = replay(hs, PROVISIONAL);
  raw.baseline = base;
  out("## Baseline: the provisional settings");
  out("");
  out("| Market types | Leverage | Trials | Refused at open | Liquidated | Steps per liquidated position | Cut to 1x | Returned | Winners | Losers | Liquidated got back | Bad debt per $1k | Bad-debt positions | Penalties | Pool |");
  out("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const [label, kinds] of [["hourly", ["hourly"]], ["longer-dated", LONGER]] as [string, Kind[]][]) {
    for (const l of [1.5, 2, 3, 4]) {
      const g = group(base, kinds, l);
      out(`| ${label} | ${l}x | ${g.trials} | ${pct(g.refused)} | ${pct(g.liquidated)} | ${g.stepsPerLiquidated.toFixed(2)} | ${pct(g.cuts)} | ${usd(g.returned)} | ${usd(g.winners)} | ${usd(g.losers)} | ${usd(g.liqReturned)} | ${perK(g.badDebt)} | ${pct(g.badDebtPositions, 2)} | ${usd(g.penalties)} | ${usd(g.pool)} |`);
    }
  }
  out("");

  out("## A. Reduce-only lead (cut to 1x)");
  out("");
  out("### A1. Hourly crypto");
  out("");
  const leadCols: [string, (g: ReturnType<typeof group>) => string][] = [
    ["bad debt per $1k", (g) => perK(g.badDebt)],
    ["bad-debt positions", (g) => pct(g.badDebtPositions, 2)],
    ["winners got", (g) => usd(g.winners)],
    ["pool", (g) => usd(g.pool)],
  ];
  lines.push(...table(hs, [2, 5, 10].map((m) => variant(`${m} min`, {}, { hourly: m * 60 })), ["hourly"], leadCols, [2, 4], raw, "leadHourly"));
  out("");
  out("### A2. Longer-dated (monthly crypto, CPI, gas)");
  out("");
  lines.push(...table(hs, [[6, "6 h"], [24, "1 day"], [48, "2 days"]].map(([h, l]) => variant(String(l), {}, { monthly: Number(h) * 3600, cpi: Number(h) * 3600, gas: Number(h) * 3600 })), LONGER, leadCols, [2, 4], raw, "leadLonger"));
  out("");

  out("## B. Settling window (time allowed to pay every position after the result)");
  out("");
  const dev = await devnetSettling(devnetDb);
  if (dev) {
    const paid = dev.filter((r) => r.n > 0);
    out(`Live devnet (hackathon-v1): ${dev.length} markets resolved, ${paid.length} with positions left to pay. Time from the result to the last payout: ${paid.map((r) => `${r.secs} s (${r.n} positions)`).join(", ") || "none"}.`);
    raw.devnetSettling = dev;
  } else {
    out("No devnet indexer database given (`--devnet-db`).");
  }
  out("");

  out("## C. Maintenance ratio (liquidation level)");
  out("");
  const riskCols: [string, (g: ReturnType<typeof group>) => string][] = [
    ["liquidated", (g) => pct(g.liquidated)],
    ["bad debt per $1k", (g) => perK(g.badDebt)],
    ["returned", (g) => usd(g.returned)],
    ["penalties", (g) => usd(g.penalties)],
  ];
  for (const [label, kinds] of [["hourly", ["hourly"]], ["longer-dated", LONGER]] as [string, Kind[]][]) {
    out(`### ${label}`);
    out("");
    lines.push(...table(hs, [0.15, 0.2, 0.25].map((m) => variant(`${m * 100}%`, { maint: m })), kinds, riskCols, [2, 4], raw, `maint-${label}`));
    out("");
  }

  out("## D. Floor above the bankruptcy price: fixed vs scaled with the entry price");
  out("");
  const floors: Variant[] = [
    variant("none", { maintFloor: 0 }),
    variant("fixed 3c", { maintFloor: 0.03 }),
    variant("fixed 5c", { maintFloor: 0.05 }),
    variant("fixed 8c", { maintFloor: 0.08 }),
    variant("10% of entry", { maintFloor: undefined, floorShare: 0.1 }),
    variant("15% of entry", { maintFloor: undefined, floorShare: 0.15 }),
    variant("25% of entry", { maintFloor: undefined, floorShare: 0.25 }),
  ];
  const floorCols: [string, (g: ReturnType<typeof group>) => string][] = [
    ["refused", (g) => pct(g.refused)],
    ["liquidated", (g) => pct(g.liquidated)],
    ["bad debt per $1k", (g) => perK(g.badDebt)],
    ["bad-debt positions", (g) => pct(g.badDebtPositions, 2)],
    ["returned", (g) => usd(g.returned)],
  ];
  for (const [label, kinds] of [["hourly", ["hourly"]], ["longer-dated", LONGER]] as [string, Kind[]][]) {
    out(`### ${label}`);
    out("");
    lines.push(...table(hs, floors, kinds, floorCols, [1.5, 2, 4], raw, `floor-${label}`));
    out("");
  }
  out("### Highest leverage that can open, by entry price");
  out("");
  const entries = [0.05, 0.1, 0.15, 0.2, 0.3, 0.5];
  out(`| Floor | ${entries.map((e) => `${Math.round(e * 100)}c`).join(" | ")} |`);
  out(`| --- | ${entries.map(() => "---").join(" | ")} |`);
  for (const v of floors) out(`| ${v.label} | ${entries.map((e) => `${maxOpen(e, v.rules.risk)}x`).join(" | ")} |`);
  out("");

  out("## E. Partial liquidation target");
  out("");
  const liqCols: [string, (g: ReturnType<typeof group>) => string][] = [
    ["steps per liquidated", (g) => g.stepsPerLiquidated.toFixed(2)],
    ["liquidated got back", (g) => usd(g.liqReturned)],
    ["bad debt per $1k", (g) => perK(g.badDebt)],
    ["penalties", (g) => usd(g.penalties)],
  ];
  lines.push(...table(hs, [0.25, 0.3, 0.4].map((t) => variant(`${t * 100}%`, { targetRatio: t })), ["hourly", ...LONGER], liqCols, [2, 4], raw, "target"));
  out("");

  out("## F. Penalty on the closed part's equity");
  out("");
  const penCols: [string, (g: ReturnType<typeof group>) => string][] = [
    ["liquidated got back", (g) => usd(g.liqReturned)],
    ["penalties", (g) => usd(g.penalties)],
    ["bad debt per $1k", (g) => perK(g.badDebt)],
    ["pool", (g) => usd(g.pool)],
  ];
  lines.push(...table(hs, [0.1, 0.25, 0.5, 0.75, 1].map((p) => variant(p === 1 ? "100% (hackathon-v1)" : `${p * 100}%`, { penalty: p, partial: p < 1 })), ["hourly", ...LONGER], penCols, [2, 4], raw, "penalty"));
  out("");
  out("### Insurance coverage: half the penalty against bad debt (hourly)");
  out("");
  out("| Penalty | 2x insurance in per $1k | 2x bad debt per $1k (9 s / 30 s stress) | 4x insurance in per $1k | 4x bad debt per $1k (9 s / 30 s stress) |");
  out("| --- | --- | --- | --- | --- |");
  for (const p of [0.1, 0.25, 0.5]) {
    const baseRows = replay(hs, variant(`p${p}`, { penalty: p }).rules);
    const stressRows = replay(hs, variant(`p${p}s`, { penalty: p, trigger: "low", latencySecs: 30 }).rules);
    const cell = (l: number) => {
      const g = group(baseRows, ["hourly"], l);
      const st = group(stressRows, ["hourly"], l);
      return [perK(0.5 * g.penalties), `${perK(g.badDebt)} / ${perK(st.badDebt)}`];
    };
    out(`| ${p * 100}% | ${[...cell(2), ...cell(4)].join(" | ")} |`);
  }
  out("");

  out("## G. Full liquidation when less than this share would remain");
  out("");
  const remCols: [string, (g: ReturnType<typeof group>) => string][] = [
    ["full share of steps", (g) => pct(g.fullShare)],
    ["steps per liquidated", (g) => g.stepsPerLiquidated.toFixed(2)],
    ["liquidated got back", (g) => usd(g.liqReturned)],
    ["bad debt per $1k", (g) => perK(g.badDebt)],
  ];
  lines.push(...table(hs, [0.05, 0.1, 0.2].map((m) => variant(`${m * 100}%`, { minRemaining: m })), ["hourly", ...LONGER], remCols, [2, 4], raw, "minRemaining"));
  out("");

  out("## H. Full liquidation below a position value (by position size)");
  out("");
  const sizeVariants: Variant[] = [];
  for (const margin of [25, 100]) for (const min of [5, 10, 25]) sizeVariants.push(variant(`$${min} min, $${margin} positions`, { minPartialValueUsd: min, marginUsd: margin }));
  lines.push(...table(hs, sizeVariants, ["hourly", ...LONGER], remCols, [2, 4], raw, "minSize"));
  out("");

  const stress: string[] = [];
  {
    const variants: [string, Partial<RiskParams>][] = [
      ["candle close, bot at 9 s (base)", {}],
      ["candle low, bot at 9 s", { trigger: "low" }],
      ["candle low, bot at 30 s", { trigger: "low", latencySecs: 30 }],
    ];
    const floorOpts: [string, Partial<RiskParams>][] = [
      ["no floor", { maintFloor: 0 }],
      ["fixed 5c", { maintFloor: 0.05 }],
      ["15% of entry", { maintFloor: undefined, floorShare: 0.15 }],
    ];
    stress.push("## J. Stress: liquidations at each period's lowest bid quote, and a slower bot (hourly)");
    stress.push("");
    stress.push("| Floor | Model | 1.5x bad debt per $1k | 1.5x bad-debt positions | 2x bad debt per $1k | 2x bad-debt positions | 4x bad debt per $1k | 4x bad-debt positions |");
    stress.push("| --- | --- | --- | --- | --- | --- | --- | --- |");
    const store: Record<string, unknown> = {};
    for (const [fl, fr] of floorOpts) {
      for (const [ml, mr] of variants) {
        const rows = replay(hs, variant(`${fl} / ${ml}`, { ...fr, ...mr }).rules);
        store[`${fl} / ${ml}`] = rows;
        const cells = [1.5, 2, 4].flatMap((l) => {
          const g = group(rows, ["hourly"], l);
          return g.refused > 0.999 ? ["all refused", "all refused"] : [perK(g.badDebt), pct(g.badDebtPositions, 2)];
        });
        stress.push(`| ${fl} | ${ml} | ${cells.join(" | ")} |`);
      }
    }
    raw.stress = store;
    stress.push("");
  }

  out("## I. Trade prints: how far the price moves within the bot's reaction time (hourly)");
  out("");
  for (const w of [10, 30]) {
    const m = tradeMoves(hs, trades, w);
    const model = candleMoves(hs, w);
    out(`Window ${w} s (${m.markets} hourly markets with bid-side prints):`);
    out("");
    out("| Sample | Time to close | Windows | median | p99 | p99.9 | max | over 2.5c | over 5c |");
    out("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
    const samples: [string, string, number[]][] = [];
    for (let b = 0; b < 3; b++) samples.push(["trade prints", BUCKETS[b]!, m.moves[b]!], ["candle model", BUCKETS[b]!, model[b]!]);
    for (const [label, when, xs] of samples) {
      out(`| ${label} | ${when} | ${xs.length} | ${(m.q(xs, 0.5) * 100).toFixed(1)}c | ${(m.q(xs, 0.99) * 100).toFixed(1)}c | ${(m.q(xs, 0.999) * 100).toFixed(1)}c | ${(m.q(xs, 1) * 100).toFixed(1)}c | ${pct(m.share(xs, 0.025), 2)} | ${pct(m.share(xs, 0.05), 2)} |`);
    }
    out("");
  }

  lines.push(...stress);
  const md = lines.join("\n");
  console.log(md);
  writeFileSync(path.join(CACHE_DIR, "p1-03.md"), md);
  writeFileSync(path.join(CACHE_DIR, "p1-03.json"), JSON.stringify(raw, null, 1));
}

if (process.argv[1]?.endsWith("validate.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
