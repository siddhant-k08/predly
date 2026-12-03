import { writeFileSync } from "node:fs";
import path from "node:path";
import { CACHE_DIR, loadHistory, type Kind, type MarketHistory } from "./history";
import { simulate, type Outcome, type PricePoint, type RiskParams } from "./sim";

const valid = (v: number) => v > 0 && v < 1;

export function outcomePath(h: MarketHistory, outcome: 0 | 1): PricePoint[] {
  const out: PricePoint[] = [];
  for (const b of h.bars) {
    if (outcome === 0) {
      if (!b.bid || !valid(b.bid.c) || !valid(b.bid.o)) continue;
      const low = valid(b.bid.l) ? b.bid.l : Math.min(b.bid.o, b.bid.c);
      out.push({ t: b.t, o: b.bid.o, l: low, c: b.bid.c });
    } else {
      if (!b.ask || !valid(b.ask.c) || !valid(b.ask.o)) continue;
      const low = valid(b.ask.h) ? 1 - b.ask.h : 1 - Math.max(b.ask.o, b.ask.c);
      out.push({ t: b.t, o: 1 - b.ask.o, l: low, c: 1 - b.ask.c });
    }
  }
  return out;
}

const ENTRY_TTC: Record<Kind, number[]> = {
  hourly: [55, 45, 30, 20, 10].map((m) => m * 60),
  monthly: [28, 21, 14, 7, 3, 1].map((d) => d * 86_400),
  cpi: [28, 21, 14, 7, 3, 1].map((d) => d * 86_400),
  gas: [28, 21, 14, 7, 3, 1].map((d) => d * 86_400),
};
const ttcLabel = (k: Kind, s: number) => (k === "hourly" ? `${s / 60} min` : `${s / 86_400} d`);

type Trial = { kind: Kind; ttc: number; outcome: 0 | 1; won: boolean; entryPrice: number; path: PricePoint[]; entry: number; closeTs: number };

export function trials(hs: MarketHistory[]): Trial[] {
  const out: Trial[] = [];
  for (const h of hs) {
    for (const outcome of [0, 1] as const) {
      const p = outcomePath(h, outcome);
      if (p.length < 3) continue;
      for (const ttc of ENTRY_TTC[h.kind]) {
        let entry = -1;
        for (let i = 0; i < p.length; i++) if (p[i]!.t <= h.closeTs - ttc) entry = i;
        if (entry < 0 || entry >= p.length - 1) continue;
        const e = p[entry]!.c;
        if (e < 0.1 || e > 0.9) continue;
        out.push({ kind: h.kind, ttc, outcome, won: h.result === outcome, entryPrice: e, path: p, entry, closeTs: h.closeTs });
      }
    }
  }
  return out;
}

const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`;
const usd = (x: number) => x.toFixed(3);
const quantile = (xs: number[], q: number) => {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};

function run(ts: Trial[], L: number, r: RiskParams): Outcome[] {
  return ts.map((t) => simulate(t.path, t.entry, L, t.won, t.closeTs, r));
}

const BASE: RiskParams = {
  maint: 0.2, penalty: 0.5, insuranceShare: 0.5, partial: false, targetRatio: 0.3, minRemaining: 0.1, settleWindowSecs: 0,
  openFeeBps: 10, profitFeeBps: 1_000,
};
const FLOOR = 0.05;
const TRADING: RiskParams = { ...BASE, partial: true, targetRatio: 0.3, penalty: 0.5, maintFloor: FLOOR };

function main() {
  const hs = loadHistory();
  const kinds: Kind[] = ["hourly", "monthly", "cpi", "gas"];
  const lines: string[] = [];
  const out = (s = "") => lines.push(s);
  const results: Record<string, unknown> = {};

  out("## Data");
  out("");
  out("| Market type | Markets | Periods | Period | Date range (UTC) |");
  out("| --- | --- | --- | --- | --- |");
  for (const k of kinds) {
    const m = hs.filter((h) => h.kind === k);
    if (m.length === 0) continue;
    const from = new Date(Math.min(...m.map((h) => h.openTs)) * 1000).toISOString().slice(0, 10);
    const to = new Date(Math.max(...m.map((h) => h.closeTs)) * 1000).toISOString().slice(0, 10);
    out(`| ${k} | ${m.length} | ${m.reduce((s, h) => s + h.bars.length, 0)} | ${m[0]!.periodSecs === 60 ? "1 min" : "1 h"} | ${from} to ${to} |`);
  }
  const all = trials(hs);
  out("");
  out(`${all.length} trial positions: each market, each outcome, each entry time with the entry price between 10c and 90c.`);

  out("");
  out("## A. How far a price falls within one period, by time to close");
  out("");
  out("Drop from the previous close to this period's close (a sustained move), in cents, and the p99 drop to the period's lowest quote (every tick, a stress case). A liquidation lands below the bankruptcy price when the price falls further than the gap between the liquidation and bankruptcy prices before the bot acts.");
  out("");
  out("| Market type | Time to close | Periods | median | p90 | p99 | p99.9 | max | p99 to the low |");
  out("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  const bucketsFor = (k: Kind): [number, number, string][] =>
    k === "hourly"
      ? [[60 * 60, 30 * 60, "60-30 min"], [30 * 60, 15 * 60, "30-15 min"], [15 * 60, 5 * 60, "15-5 min"], [5 * 60, 0, "last 5 min"]]
      : [[400 * 86_400, 7 * 86_400, "> 7 days"], [7 * 86_400, 86_400, "7-1 days"], [86_400, 6 * 3_600, "24-6 h"], [6 * 3_600, 0, "last 6 h"]];
  const moves: Record<string, number[]> = {};
  const lows: Record<string, number[]> = {};
  for (const h of hs) {
    for (const outcome of [0, 1] as const) {
      const p = outcomePath(h, outcome);
      for (let i = 1; i < p.length; i++) {
        const ttc = h.closeTs - p[i]!.t;
        const drop = Math.max(0, p[i - 1]!.c - p[i]!.c) * 100;
        const dropLow = Math.max(0, p[i - 1]!.c - p[i]!.l) * 100;
        for (const [hi, lo, label] of bucketsFor(h.kind)) {
          if (ttc <= hi && ttc > lo) {
            (moves[`${h.kind}|${label}`] ??= []).push(drop);
            (lows[`${h.kind}|${label}`] ??= []).push(dropLow);
          }
        }
      }
    }
  }
  results.A = {};
  for (const k of kinds) {
    for (const [, , label] of bucketsFor(k)) {
      const xs = moves[`${k}|${label}`];
      if (!xs?.length) continue;
      const ls = lows[`${k}|${label}`]!;
      (results.A as Record<string, unknown>)[`${k}|${label}`] = { p99: quantile(xs, 0.99), p999: quantile(xs, 0.999), p99low: quantile(ls, 0.99) };
      out(`| ${k} | ${label} | ${xs.length} | ${quantile(xs, 0.5).toFixed(1)} | ${quantile(xs, 0.9).toFixed(1)} | ${quantile(xs, 0.99).toFixed(1)} | ${quantile(xs, 0.999).toFixed(1)} | ${Math.max(...xs).toFixed(0)} | ${quantile(ls, 0.99).toFixed(1)} |`);
    }
  }

  out("");
  out("## B. Liquidations and shortfalls by maintenance ratio and leverage (trading only)");
  out("");
  out("Share of positions liquidated before the close, and share of positions whose liquidation landed below the bankruptcy price (the trader's loss exceeded the margin), by market type.");
  out("");
  const maints = [0.1, 0.15, 0.2, 0.25, 0.3];
  const levs = [1.5, 2, 3, 4];
  const tradingOnly = (ts: Trial[]) => ts.map((t) => ({ ...t, path: t.path, won: t.won }));
  results.B = {};
  for (const k of kinds) {
    const ts = all.filter((t) => t.kind === k);
    if (ts.length === 0) continue;
    out(`**${k}** (${ts.length} trials): liquidated / shortfall`);
    out("");
    out(`| maint | ${levs.map((l) => `${l}x`).join(" | ")} |`);
    out(`| --- | ${levs.map(() => "---").join(" | ")} |`);
    for (const m of maints) {
      const cells = levs.map((L) => {
        const os = run(tradingOnly(ts), L, { ...BASE, maint: m, settleWindowSecs: 600 });
        const trading = os.filter((o) => o.liquidated && (o.firstLiqTtc ?? 0) > 0);
        const short = os.filter((o) => o.shortfall > 1e-9 && !o.liquidatedInSettling && (o.firstLiqTtc ?? 0) > 0);
        (results.B as Record<string, unknown>)[`${k}|${m}|${L}`] = { liquidated: trading.length / os.length, shortfall: short.length / os.length };
        return `${pct(trading.length / os.length, 0)} / ${pct(short.length / os.length, 1)}`;
      });
      out(`| ${pct(m, 0)} | ${cells.join(" | ")} |`);
    }
    out("");
  }

  out("### B2. Adding a minimum gap between the liquidation and bankruptcy prices (20% maintenance)");
  out("");
  out("liquidated / shortfall, all market types together");
  out("");
  out(`| floor | ${levs.map((l) => `${l}x`).join(" | ")} |`);
  out(`| --- | ${levs.map(() => "---").join(" | ")} |`);
  for (const floor of [0, 0.03, 0.05, 0.08]) {
    const cells = levs.map((L) => {
      const os = run(all, L, { ...BASE, maintFloor: floor, settleWindowSecs: 600 });
      const liq = os.filter((o) => o.liquidated && (o.firstLiqTtc ?? 0) > 0).length / os.length;
      const sh = os.filter((o) => o.shortfall > 1e-9 && (o.firstLiqTtc ?? 0) > 0).length / os.length;
      return `${pct(liq, 0)} / ${pct(sh, 1)}`;
    });
    out(`| ${floor === 0 ? "none (today)" : `${Math.round(floor * 100)}c`} | ${cells.join(" | ")} |`);
  }
  out("");

  out(`## C. By entry time (20% maintenance, ${Math.round(FLOOR * 100)}c floor): liquidated / shortfall`);
  out("");
  for (const k of kinds) {
    const ts = all.filter((t) => t.kind === k);
    if (ts.length === 0) continue;
    out(`**${k}**`);
    out("");
    out(`| Entry | Trials | ${[1, ...levs].map((l) => `${l}x`).join(" | ")} |`);
    out(`| --- | --- | ${[1, ...levs].map(() => "---").join(" | ")} |`);
    for (const ttc of ENTRY_TTC[k]) {
      const sub = ts.filter((t) => t.ttc === ttc);
      if (sub.length === 0) continue;
      const cells = [1, ...levs].map((L) => {
        const os = run(sub, L, { ...BASE, maintFloor: FLOOR, settleWindowSecs: 600 });
        const liq = os.filter((o) => o.liquidated && (o.firstLiqTtc ?? 0) > 0).length / os.length;
        const sh = os.filter((o) => o.shortfall > 1e-9 && (o.firstLiqTtc ?? 0) > 0).length / os.length;
        return `${pct(liq, 0)} / ${pct(sh, 1)}`;
      });
      out(`| ${ttcLabel(k, ttc)} before close | ${sub.length} | ${cells.join(" | ")} |`);
    }
    out("");
  }

  out("## D. What liquidated and losing traders get back, per $1 of margin (20% maintenance)");
  out("");
  out("`returned` = average paid back to the trader across all trials of that leverage (winners included); `liq. returned` = average returned on positions that were liquidated; `insurance net` = insurance share of penalties minus shortfalls, per trial; `pool` = pool and protocol result per trial. Fees included (0.1% open, 10% of profit).");
  out("");
  const variants: [string, RiskParams][] = [
    ["today: full, all margin to the pool, jump", { ...BASE, penalty: 1, settleWindowSecs: 0 }],
    ["full, penalty 50%, jump", { ...BASE, penalty: 0.5, settleWindowSecs: 0 }],
    ["full, penalty 50%, 10 min glide", { ...BASE, penalty: 0.5, settleWindowSecs: 600 }],
    ["partial to 30%, penalty 50%, 10 min glide", { ...BASE, penalty: 0.5, partial: true, settleWindowSecs: 600 }],
    ["partial to 30%, penalty 25%, 10 min glide", { ...BASE, penalty: 0.25, partial: true, settleWindowSecs: 600 }],
    ["partial to 30%, penalty 100%, 10 min glide", { ...BASE, penalty: 1, partial: true, settleWindowSecs: 600 }],
  ];
  for (const k of kinds) {
    const ts = all.filter((t) => t.kind === k);
    if (ts.length === 0) continue;
    out(`**${k}**, 2x`);
    out("");
    out("| Rule | liquidated | liq. returned | returned | shortfall per trial | insurance net per trial | pool per trial |");
    out("| --- | --- | --- | --- | --- | --- | --- |");
    for (const [label, r] of variants) {
      const os = run(ts, 2, r);
      const liq = os.filter((o) => o.liquidated);
      const ret = os.reduce((s, o) => s + o.returned, 0) / os.length;
      const liqRet = liq.length ? liq.reduce((s, o) => s + o.returned, 0) / liq.length : 0;
      const short = os.reduce((s, o) => s + o.shortfall, 0) / os.length;
      const ins = os.reduce((s, o) => s + r.insuranceShare * o.penalty - o.shortfall, 0) / os.length;
      const pool = os.reduce((s, o) => s + (1 - o.returned) - r.insuranceShare * o.penalty, 0) / os.length;
      out(`| ${label} | ${pct(liq.length / os.length, 0)} | ${usd(liqRet)} | ${usd(ret)} | ${usd(short)} | ${usd(ins)} | ${usd(pool)} |`);
    }
    out("");
  }

  out("## E. Losing positions: dollars kept per $1 of margin, by leverage (20% maintenance, 10 min glide)");
  out("");
  out("With a glide, a leveraged loser is liquidated on the way to $0 and keeps part of its remainder; a 1x loser rides to $0 and keeps nothing.");
  out("");
  out(`| Market type | penalty | ${[1, ...levs].map((l) => `${l}x`).join(" | ")} |`);
  out(`| --- | --- | ${[1, ...levs].map(() => "---").join(" | ")} |`);
  for (const k of kinds) {
    const losers = all.filter((t) => t.kind === k && !t.won);
    if (losers.length === 0) continue;
    for (const penalty of [0.25, 0.5, 1]) {
      const cells = [1, ...levs].map((L) => usd(run(losers, L, { ...BASE, penalty, settleWindowSecs: 600 }).reduce((s, o) => s + o.returned, 0) / losers.length));
      out(`| ${k} | ${pct(penalty, 0)} | ${cells.join(" | ")} |`);
    }
  }

  out("");
  out("## G. How a market ends: jump, glide after the result, or cut to 1x before the close");
  out("");
  out(`Same trading rules in every row (20% maintenance with a ${Math.round(FLOOR * 100)}c floor, partial liquidation to 30%, 50% penalty, fees). Only the ending differs. Per $1 of margin: \`winners\` / \`losers\` = average returned to positions on the winning / losing side; \`shortfall\` = losses beyond the margin per trial; \`pool\` = pool and protocol result per trial, fees included.`);
  out("");
  const cutShort: Record<Kind, number> = { hourly: 5 * 60, monthly: 6 * 3_600, cpi: 6 * 3_600, gas: 6 * 3_600 };
  const cutLong: Record<Kind, number> = { hourly: 10 * 60, monthly: 86_400, cpi: 86_400, gas: 86_400 };
  results.G = {};
  for (const k of kinds) {
    const ts = all.filter((t) => t.kind === k);
    if (ts.length === 0) continue;
    const designs: [string, RiskParams][] = [
      ["jump to the result", { ...TRADING, settleWindowSecs: 0 }],
      ["10 min glide after the result, 50% penalty in the glide", { ...TRADING, settleWindowSecs: 600, settlePenalty: 0.5 }],
      ["10 min glide after the result, 100% penalty in the glide", { ...TRADING, settleWindowSecs: 600, settlePenalty: 1 }],
      [`cut to 1x ${ttcLabel(k, cutLong[k]).replace(" d", " day")} before close`, { ...TRADING, settleWindowSecs: 0, flatBeforeCloseSecs: cutLong[k] }],
      [`cut to 1x ${k === "hourly" ? "5 min" : "6 h"} before close`, { ...TRADING, settleWindowSecs: 0, flatBeforeCloseSecs: cutShort[k] }],
    ];
    for (const L of [2, 4]) {
      out(`**${k}, ${L}x** (${ts.length} trials)`);
      out("");
      out("| Design | winners | losers | shortfall | pool |");
      out("| --- | --- | --- | --- | --- |");
      for (const [label, r] of designs) {
        const os = run(ts, L, r);
        const w = ts.map((t, i) => [t, os[i]!] as const);
        const winners = w.filter(([t]) => t.won), losers = w.filter(([t]) => !t.won);
        const avg = (xs: (readonly [Trial, Outcome])[]) => (xs.length ? xs.reduce((s, [, o]) => s + o.returned, 0) / xs.length : 0);
        const short = os.reduce((s, o) => s + o.shortfall, 0) / os.length;
        const pool = os.reduce((s, o) => s + (1 - o.returned) - r.insuranceShare * o.penalty, 0) / os.length;
        (results.G as Record<string, unknown>)[`${k}|${L}|${label}`] = { winners: avg(winners), losers: avg(losers), shortfall: short, pool };
        out(`| ${label} | ${usd(avg(winners))} | ${usd(avg(losers))} | ${usd(short)} | ${usd(pool)} |`);
      }
      out("");
    }
  }

  out("");
  out("## H. Proposed entry margin by time to close, tested");
  out("");
  out("Each trial opens at the highest leverage the proposed curve allows at its entry time, with the trading rules of section G and a cut to 1x before close (5 min for hourly markets, 1 day for the others). Shortfall is shown in dollars per trial and as the share of trials losing more than half a cent beyond their margin.");
  out("");
  const curve = (ttc: number) => (ttc >= 86_400 ? 4 : ttc >= 3_600 ? 3 : ttc >= 15 * 60 ? 2 : ttc >= 5 * 60 ? 1.5 : 0);
  out("| Time to close | Entry margin | Max leverage |");
  out("| --- | --- | --- |");
  for (const [label, ttc] of [["24 h or more", 86_400], ["1 h to 24 h", 3_600], ["15 min to 1 h", 900], ["5 to 15 min", 300], ["last 5 min", 0]] as const) {
    const L = curve(ttc);
    out(`| ${label} | ${L ? pct(1 / L, 0) : "no new positions"} | ${L ? `${L}x` : "-"} |`);
  }
  out("");
  out("| Market type | Trials | liquidated | shortfall per trial | trials with a shortfall | trader returned | insurance net | pool |");
  out("| --- | --- | --- | --- | --- | --- | --- | --- |");
  results.H = {};
  for (const k of kinds) {
    const cut = k === "hourly" ? 5 * 60 : 86_400;
    const ts = all.filter((t) => t.kind === k && curve(t.ttc) > 0 && t.ttc > cut);
    if (ts.length === 0) continue;
    const os = ts.map((t) => simulate(t.path, t.entry, curve(t.ttc), t.won, t.closeTs, { ...TRADING, flatBeforeCloseSecs: cut }));
    const liq = os.filter((o) => o.liquidated).length / os.length;
    const shortUsd = os.reduce((s, o) => s + o.shortfall, 0) / os.length;
    const sh = os.filter((o) => o.shortfall > 0.005).length / os.length;
    const ret = os.reduce((s, o) => s + o.returned, 0) / os.length;
    const ins = os.reduce((s, o) => s + TRADING.insuranceShare * o.penalty - o.shortfall, 0) / os.length;
    const pool = os.reduce((s, o) => s + (1 - o.returned) - TRADING.insuranceShare * o.penalty, 0) / os.length;
    (results.H as Record<string, unknown>)[k] = { liq, shortUsd, sh, ret, ins, pool };
    out(`| ${k} | ${ts.length} | ${pct(liq, 0)} | ${usd(shortUsd)} | ${pct(sh, 1)} | ${usd(ret)} | ${usd(ins)} | ${usd(pool)} |`);
  }

  out("");
  out("## I. Open interest add-on (not testable on Kalshi history)");
  out("");
  out("Kalshi's history says nothing about how full our pool's per-market cap gets, so this part is a rule, not a fitted number: the entry margin rises linearly with the market's reserved payout as a share of its cap (5% of LP assets). The worst case for the pool on one market is the cap itself, whatever the add-on; the add-on slows how fast the cap fills.");
  out("");
  out("| Cap used | Add-on | Entry margin at 24 h+ (base 25%) | Max leverage |");
  out("| --- | --- | --- | --- |");
  for (const used of [0, 0.25, 0.5, 0.75, 1]) {
    const add = 0.25 * used;
    out(`| ${pct(used, 0)} | +${pct(add, 0)} | ${pct(0.25 + add, 0)} | ${(1 / (0.25 + add)).toFixed(2)}x |`);
  }

  out("");
  out("## F. Late reversals: the side priced at 80c or more that went on to lose");
  out("");
  out("| Market type | Checked at | Markets with a side >= 80c | that side lost |");
  out("| --- | --- | --- | --- |");
  const checks: Record<Kind, number[]> = { hourly: [30, 15, 10, 5, 2].map((m) => m * 60), monthly: [7, 3, 1].map((d) => d * 86_400), cpi: [7, 3, 1].map((d) => d * 86_400), gas: [7, 3, 1].map((d) => d * 86_400) };
  for (const k of kinds) {
    const ms = hs.filter((h) => h.kind === k);
    for (const ttc of checks[k]) {
      let n = 0, lost = 0;
      for (const h of ms) {
        const yes = outcomePath(h, 0);
        const at = yes.filter((p) => p.t <= h.closeTs - ttc).at(-1);
        if (!at) continue;
        const fav = at.c >= 0.8 ? 0 : at.c <= 0.2 ? 1 : null;
        if (fav === null) continue;
        n++;
        if (h.result !== fav) lost++;
      }
      if (n) out(`| ${k} | ${ttcLabel(k, ttc)} before close | ${n} | ${lost} (${pct(lost / n)}) |`);
    }
  }

  const md = lines.join("\n");
  console.log(md);
  writeFileSync(path.join(CACHE_DIR, "report.md"), md);
  writeFileSync(path.join(CACHE_DIR, "results.json"), JSON.stringify(results, null, 1));
}

if (process.argv[1]?.endsWith("run.ts")) main();
