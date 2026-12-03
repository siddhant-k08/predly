import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CACHE_DIR, loadHistory, type Kind, type MarketHistory } from "./history";
import { trials } from "./run";
import { simulate, type RiskParams } from "./sim";

export type RuleSet = {
  name: string;
  risk: RiskParams;
  reduceOnlySecs: Partial<Record<Kind, number>>;
  leverages: number[];
  entryMargin?: { baseBps: number; steps: { withinSecs: number; marginBps: number }[] };
};

export function maxLeverageAt(e: RuleSet["entryMargin"], ttc: number): number {
  if (!e) return Infinity;
  let m = e.baseBps;
  for (const s of e.steps) if (s.withinSecs > 0 && ttc < s.withinSecs) m = Math.max(m, s.marginBps);
  return 10_000 / m;
}

export const PROVISIONAL: RuleSet = {
  name: "provisional",
  risk: {
    maint: 0.2,
    penalty: 0.5,
    insuranceShare: 0.5,
    partial: true,
    targetRatio: 0.3,
    minRemaining: 0.1,
    settleWindowSecs: 0,
    maintFloor: 0.05,
    partialBuffer: true,
    fullyPaidExempt: true,
    refuseDueOpens: true,
    marginUsd: 100,
    minPartialValueUsd: 10,
    cutTolerance: 0.995,
    openFeeBps: 10,
    profitFeeBps: 1_000,
  },
  reduceOnlySecs: { hourly: 5 * 60, monthly: 86_400, cpi: 86_400, gas: 86_400 },
  leverages: [1.5, 2, 3, 4],
};

export const HACKATHON: RuleSet = {
  name: "hackathon-v1",
  risk: { maint: 0.2, penalty: 1, insuranceShare: 0, partial: false, targetRatio: 0.3, minRemaining: 0.1, settleWindowSecs: 0, openFeeBps: 10, profitFeeBps: 1_000 },
  reduceOnlySecs: {},
  leverages: [1.5, 2, 3, 4],
};

export const PHASE1_P103: RuleSet = {
  ...PROVISIONAL,
  name: "phase1-p103",
  risk: { ...PROVISIONAL.risk, maintFloor: 0, floorShare: 0.15, targetRatio: 0.4, penalty: 0.25 },
};

export const PHASE1: RuleSet = {
  ...PHASE1_P103,
  name: "phase1",
  entryMargin: {
    baseBps: 2_500,
    steps: [
      { withinSecs: 86_400, marginBps: 3_333 },
      { withinSecs: 3_600, marginBps: 5_000 },
      { withinSecs: 900, marginBps: 6_666 },
    ],
  },
};

export const PRESETS: Record<string, RuleSet> = {
  phase1: PHASE1,
  "phase1-p103": PHASE1_P103,
  provisional: PROVISIONAL,
  hackathon: HACKATHON,
};

export type Summary = {
  kind: Kind;
  leverage: number;
  trials: number;
  refused: number;
  opened: number;
  liquidated: number;
  partialSteps: number;
  fullLiquidations: number;
  cuts: number;
  returned: number;
  badDebt: number;
  penalties: number;
  pool: number;
  withBadDebt: number;
  leverageUsed: number;
  winnersReturned: number;
  losersReturned: number;
  liquidatedReturned: number;
};

export const PERIOD: Record<Kind, number> = { hourly: 60, monthly: 3_600, cpi: 3_600, gas: 3_600 };

export function replay(hs: MarketHistory[], rules: RuleSet): Summary[] {
  const all = trials(hs);
  const out: Summary[] = [];
  const kinds = [...new Set(all.map((t) => t.kind))];
  for (const kind of kinds) {
    const lead = rules.reduceOnlySecs[kind] ?? 0;
    const ts = all.filter((t) => t.kind === kind && t.closeTs - t.path[t.entry]!.t > lead);
    for (const leverage of rules.leverages) {
      const r: RiskParams = { ...rules.risk, flatBeforeCloseSecs: lead, periodSecs: PERIOD[kind] };
      const runs = ts.map((t) => {
        const lev = Math.min(leverage, maxLeverageAt(rules.entryMargin, t.closeTs - t.path[t.entry]!.t));
        return { won: t.won, lev, o: simulate(t.path, t.entry, lev, t.won, t.closeTs, r) };
      });
      const os = runs.map((x) => x.o);
      const opened = os.filter((o) => !o.refused);
      const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
      const openedRuns = runs.filter((x) => !x.o.refused);
      const n = Math.max(1, opened.length);
      const sum = (f: (o: (typeof os)[number]) => number) => opened.reduce((s, o) => s + f(o), 0);
      out.push({
        kind,
        leverage,
        trials: os.length,
        refused: os.length - opened.length,
        opened: opened.length,
        liquidated: opened.filter((o) => o.liquidated).length,
        partialSteps: sum((o) => o.partials ?? 0),
        fullLiquidations: sum((o) => o.fulls ?? 0),
        cuts: opened.filter((o) => o.cut).length,
        returned: sum((o) => o.returned) / n,
        badDebt: sum((o) => o.shortfall) / n,
        penalties: sum((o) => o.penalty) / n,
        pool: sum((o) => 1 - o.returned) / n,
        withBadDebt: opened.filter((o) => o.shortfall > 1e-9).length / n,
        leverageUsed: avg(openedRuns.map((x) => x.lev)),
        winnersReturned: avg(openedRuns.filter((x) => x.won).map((x) => x.o.returned)),
        losersReturned: avg(openedRuns.filter((x) => !x.won).map((x) => x.o.returned)),
        liquidatedReturned: avg(opened.filter((o) => o.liquidated).map((o) => o.returned)),
      });
    }
  }
  return out;
}

const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`;
const usd = (x: number) => x.toFixed(3);

export function summaryTable(rows: Summary[]): string {
  const lines = [
    "| Market type | Leverage | Trials | Refused at open | Liquidated | Partial steps | Full liquidations | Cut to 1x | Returned | Bad debt | Bad-debt positions | Penalties | Pool |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const s of rows) {
    const o = Math.max(1, s.opened);
    lines.push(
      `| ${s.kind} | ${s.leverage}x | ${s.trials} | ${pct(s.refused / Math.max(1, s.trials))} | ${pct(s.liquidated / o)} | ${s.partialSteps} | ${s.fullLiquidations} | ${pct(s.cuts / o)} | ${usd(s.returned)} | ${usd(s.badDebt)} | ${pct(s.withBadDebt)} | ${usd(s.penalties)} | ${usd(s.pool)} |`,
    );
  }
  return lines.join("\n");
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function main() {
  const file = arg("rules");
  const rules: RuleSet = file ? (JSON.parse(readFileSync(file, "utf8")) as RuleSet) : PRESETS[arg("preset") ?? "phase1"]!;
  if (!rules) throw new Error(`unknown preset; try one of ${Object.keys(PRESETS).join(", ")}`);
  const hs = loadHistory();
  if (hs.length === 0) throw new Error("no cached history: run backtest:fetch first");
  const rows = replay(hs, rules);
  const md = [
    `## Replay: ${rules.name}`,
    "",
    "Per $1 of margin per opened position. Returned = paid back to the trader (winners included). Bad debt = losses beyond the margin. Pool = pool, insurance and protocol together ($1 in minus returned).",
    "",
    summaryTable(rows),
  ].join("\n");
  console.log(md);
  writeFileSync(path.join(CACHE_DIR, `replay-${rules.name}.json`), JSON.stringify({ rules, rows }, null, 1));
}

if (process.argv[1]?.endsWith("replay.ts")) main();
