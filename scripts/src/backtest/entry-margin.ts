import { writeFileSync } from "node:fs";
import path from "node:path";
import { CACHE_DIR, loadHistory, type MarketHistory } from "./history";
import { PHASE1_P103 as PHASE1, replay, type RuleSet, type Summary } from "./replay";

type Curve = NonNullable<RuleSet["entryMargin"]>;
const step = (withinSecs: number, marginBps: number) => ({ withinSecs, marginBps });

export const TIME_OPTIONS: [string, Curve][] = [
  ["flat 25% (no time steps)", { baseBps: 2_500, steps: [] }],
  ["2x in the last hour before reduce-only (hackathon-v1, off-chain)", { baseBps: 2_500, steps: [step(3_900, 5_000)] }],
  ["3x within a day, 2x within an hour, 1.5x within 15 min (provisional)", { baseBps: 2_500, steps: [step(86_400, 3_333), step(3_600, 5_000), step(900, 6_666)] }],
  ["3x within an hour, 2x within 15 min", { baseBps: 2_500, steps: [step(3_600, 3_333), step(900, 5_000)] }],
];

export const BASE_OPTIONS: [string, number][] = [
  ["25% (4x)", 2_500],
  ["28.57% (3.5x)", 2_857],
  ["33.33% (3x)", 3_333],
];

export const OI_OPTIONS: [string, number, number][] = [
  ["+25 points from 25% used (provisional)", 2_500, 2_500],
  ["+25 points from 0% used (the 2 Dec rule)", 0, 2_500],
  ["+50 points from 50% used", 5_000, 5_000],
];

const STRESS: Partial<RuleSet["risk"]> = { trigger: "low", latencySecs: 30 };
const usd = (x: number) => x.toFixed(3);
const per1k = (x: number) => `$${(x * 1000).toFixed(2)}`;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

function run(hs: MarketHistory[], rules: RuleSet, extra: Partial<RuleSet["risk"]> = {}): Summary[] {
  return replay(hs, { ...rules, risk: { ...rules.risk, ...extra } as RuleSet["risk"] });
}

export function oiMaxLeverage(used: number, start: number, addon: number, base = 2_500): number {
  const a = used <= start ? 0 : Math.ceil((addon * (used - start)) / (10_000 - start));
  return Math.min(4, 10_000 / (base + a));
}

export function report(hs: MarketHistory[]): string {
  const lines: string[] = [];
  const out = (s = "") => lines.push(s);

  out("## Time steps: hourly crypto, 4x asked");
  out();
  out("Each trial asks for 4x and gets the most the curve allows at its entry time (55, 45, 30, 20 or 10 min before the close). Longer-dated entries are 3 days or more from the close, so no curve here changes them. Money per $1 of margin.");
  out();
  out("| Curve | Leverage used | Liquidated | Returned | Winners got | Bad debt per $1k (bot at 9 s) | Bad debt per $1k (stress) | Positions with bad debt (stress) |");
  out("| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const [label, curve] of TIME_OPTIONS) {
    const rules: RuleSet = { ...PHASE1, entryMargin: curve, leverages: [4] };
    const b = run(hs, rules).find((r) => r.kind === "hourly")!;
    const s = run(hs, rules, STRESS).find((r) => r.kind === "hourly")!;
    out(`| ${label} | ${b.leverageUsed.toFixed(2)}x | ${pct(b.liquidated / Math.max(1, b.opened))} | ${usd(b.returned)} | ${usd(b.winnersReturned)} | ${per1k(b.badDebt)} | ${per1k(s.badDebt)} | ${pct(s.withBadDebt)} |`);
  }
  out();

  out("## Base rate: longer-dated markets, highest leverage asked");
  out();
  out("| Base rate | Leverage used | Liquidated | Returned | Winners got | Bad debt per $1k (bot at 9 s) | Bad debt per $1k (stress) |");
  out("| --- | --- | --- | --- | --- | --- | --- |");
  for (const [label, base] of BASE_OPTIONS) {
    const rules: RuleSet = { ...PHASE1, entryMargin: { baseBps: base, steps: [] }, leverages: [4] };
    const b = run(hs, rules).find((r) => r.kind === "monthly")!;
    const s = run(hs, rules, STRESS).find((r) => r.kind === "monthly")!;
    out(`| ${label} | ${b.leverageUsed.toFixed(2)}x | ${pct(b.liquidated / Math.max(1, b.opened))} | ${usd(b.returned)} | ${usd(b.winnersReturned)} | ${per1k(b.badDebt)} | ${per1k(s.badDebt)} |`);
  }
  out();

  out("## Open-interest add-on (a rule, not testable on history)");
  out();
  out("Highest leverage once this share of the market's cap is used, the new position included, at the base 25%.");
  out();
  out("| Option | 25% used | 50% | 75% | 100% |");
  out("| --- | --- | --- | --- | --- |");
  for (const [label, start, addon] of OI_OPTIONS) {
    const cells = [2_500, 5_000, 7_500, 10_000].map((u) => `${oiMaxLeverage(u, start, addon).toFixed(2)}x`);
    out(`| ${label} | ${cells.join(" | ")} |`);
  }
  return lines.join("\n");
}

function main() {
  const hs = loadHistory();
  if (hs.length === 0) throw new Error("no cached history: run backtest:fetch first");
  const md = report(hs);
  console.log(md);
  writeFileSync(path.join(CACHE_DIR, "p1-04.md"), md + "\n");
}

if (process.argv[1]?.endsWith("entry-margin.ts")) main();
