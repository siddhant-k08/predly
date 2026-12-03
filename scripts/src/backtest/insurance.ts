import { writeFileSync } from "node:fs";
import path from "node:path";
import { CACHE_DIR, loadHistory, type MarketHistory } from "./history";
import { maxLeverageAt, PERIOD, PHASE1, type RuleSet } from "./replay";
import { trials } from "./run";
import { simulate, type RiskParams } from "./sim";

export type Flow = { t: number; lpFees: number; penalty: number; unpaid: number };

const LP_PROFIT_SHARE = 0.7;

export function flows(hs: MarketHistory[], rules: RuleSet, extra: Partial<RiskParams> = {}, asked = 4): Flow[] {
  const out: Flow[] = [];
  for (const t of trials(hs)) {
    const lead = rules.reduceOnlySecs[t.kind] ?? 0;
    const ttc = t.closeTs - t.path[t.entry]!.t;
    if (ttc <= lead) continue;
    const lev = Math.min(asked, maxLeverageAt(rules.entryMargin, ttc));
    const r: RiskParams = { ...rules.risk, ...extra, flatBeforeCloseSecs: lead, periodSecs: PERIOD[t.kind] };
    const o = simulate(t.path, t.entry, lev, t.won, t.closeTs, r);
    if (o.refused) continue;
    const openFee = o.openFee ?? 0;
    out.push({
      t: t.closeTs,
      lpFees: openFee + LP_PROFIT_SHARE * (o.profitFee ?? 0),
      penalty: o.penalty,
      unpaid: Math.max(0, o.shortfall - openFee),
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

export type FundResult = {
  inflow: number;
  unpaid: number;
  drawn: number;
  lpBorne: number;
  end: number;
  short: number;
  worstShare: number;
};

export function runFund(fl: Flow[], feeShare: number, penaltyShare: number): FundResult {
  let bal = 0;
  let inflow = 0;
  let unpaid = 0;
  let drawn = 0;
  let lpBorne = 0;
  let short = 0;
  let worstShare = 0;
  for (let i = 0; i < fl.length; ) {
    let j = i;
    while (j < fl.length && fl[j]!.t === fl[i]!.t) j++;
    const group = fl.slice(i, j);
    for (const f of group) {
      const income = feeShare * f.lpFees + penaltyShare * f.penalty;
      bal += income;
      inflow += income;
    }
    const groupLoss = group.reduce((a, f) => a + f.unpaid, 0);
    if (groupLoss > 0) worstShare = Math.max(worstShare, bal > 0 ? groupLoss / bal : Infinity);
    for (const f of group) {
      if (f.unpaid <= 0) continue;
      const d = Math.min(bal, f.unpaid);
      bal -= d;
      drawn += d;
      unpaid += f.unpaid;
      lpBorne += f.unpaid - d;
      if (d < f.unpaid - 1e-12) short++;
    }
    i = j;
  }
  const n = Math.max(1, fl.length);
  return { inflow: inflow / n, unpaid: unpaid / n, drawn: drawn / n, lpBorne: lpBorne / n, end: bal / n, short, worstShare };
}

export const OPTIONS: [string, number, number][] = [
  ["fees 0%, penalties 50%", 0, 0.5],
  ["fees 10%, penalties 50% (provisional)", 0.1, 0.5],
  ["fees 20%, penalties 50%", 0.2, 0.5],
  ["fees 10%, penalties 25%", 0.1, 0.25],
  ["fees 10%, penalties 100%", 0.1, 1],
];

const STRESS: Partial<RiskParams> = { trigger: "low", latencySecs: 30 };
const per1k = (x: number) => `$${(x * 1000).toFixed(2)}`;

export function report(hs: MarketHistory[]): string {
  const lines: string[] = [];
  const out = (s = "") => lines.push(s);
  for (const [label, extra] of [["bot at 9 s", {}], ["stress: period low, bot at 30 s", STRESS]] as const) {
    const fl = flows(hs, PHASE1, extra);
    const fees = fl.reduce((s, f) => s + f.lpFees, 0) / fl.length;
    const pens = fl.reduce((s, f) => s + f.penalty, 0) / fl.length;
    out(`## ${label}`);
    out();
    out(`${fl.length} opened positions (4x asked, capped by the entry margin). Per $1k of margin: LP fee income ${per1k(fees)}, liquidation penalties ${per1k(pens)}.`);
    out();
    out("| Option | Into the fund (LPs give up) | Unpaid losses | Paid by the fund | Borne by LPs | Fund at the end | Losses not fully paid | Most of the fund one close time took |");
    out("| --- | --- | --- | --- | --- | --- | --- | --- |");
    for (const [name, feeShare, penaltyShare] of OPTIONS) {
      const r = runFund(fl, feeShare, penaltyShare);
      const worst = Number.isFinite(r.worstShare) ? `${(r.worstShare * 100).toFixed(0)}%` : "all (empty)";
      out(`| ${name} | ${per1k(r.inflow)} | ${per1k(r.unpaid)} | ${per1k(r.drawn)} | ${per1k(r.lpBorne)} | ${per1k(r.end)} | ${r.short} | ${worst} |`);
    }
    out();
  }
  return lines.join("\n");
}

function main() {
  const hs = loadHistory();
  if (hs.length === 0) throw new Error("no cached history: run backtest:fetch first");
  const md = report(hs);
  console.log(md);
  writeFileSync(path.join(CACHE_DIR, "p1-05.md"), md + "\n");
}

if (process.argv[1]?.endsWith("insurance.ts")) main();
