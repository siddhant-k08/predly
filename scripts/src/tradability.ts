export type SideSample = { openable: boolean; reason?: string | null };
export type BookSample = { yes: SideSample; no: SideSample; mid: number | null };
export type MarketSample = { sourceId: string; yes: SideSample; no: SideSample };
export type Snapshot = { t: number; markets: MarketSample[] };

export type ReasonKind = "depth" | "spread" | "impact" | "price range" | "no asks" | "stale" | "other";
export const REASON_KINDS: readonly ReasonKind[] = ["depth", "spread", "impact", "price range", "no asks", "stale", "other"];

export type CandidateScore = {
  sourceId: string;
  samples: number;
  anySide: number;
  bothSides: number;
  mid: number | null;
  topReason: ReasonKind | null;
};

export type SeriesReport = {
  series: string;
  marketSamples: number;
  anySide: number;
  bothSides: number;
  reasons: Record<ReasonKind, number>;
};

export type TradabilityReport = {
  snapshots: number;
  fromMs: number | null;
  toMs: number | null;
  meanShareAnySide: number;
  minShareAnySide: number;
  shareOfTimeAtLeast: number;
  target: number;
  series: SeriesReport[];
};

export function reasonKind(reason: string | null | undefined): ReasonKind {
  const r = reason ?? "";
  if (r.startsWith("book holds")) return "depth";
  if (r.startsWith("spread")) return "spread";
  if (r.startsWith("thin book")) return "impact";
  if (r.startsWith("price")) return "price range";
  if (r.startsWith("no asks")) return "no asks";
  if (r.startsWith("stale")) return "stale";
  return "other";
}

export function seriesOf(sourceId: string): string {
  return sourceId.split("-")[0] ?? sourceId;
}

const emptyReasons = (): Record<ReasonKind, number> => Object.fromEntries(REASON_KINDS.map((k) => [k, 0])) as Record<ReasonKind, number>;

function countReasons(sides: SideSample[], into: Record<ReasonKind, number>): void {
  for (const side of sides) if (!side.openable) into[reasonKind(side.reason)] += 1;
}

export function scoreCandidate(sourceId: string, samples: BookSample[]): CandidateScore {
  const n = samples.length;
  const any = samples.filter((s) => s.yes.openable || s.no.openable).length;
  const both = samples.filter((s) => s.yes.openable && s.no.openable).length;
  const reasons = emptyReasons();
  countReasons(samples.flatMap((s) => [s.yes, s.no]), reasons);
  const top = REASON_KINDS.filter((k) => reasons[k] > 0).sort((a, b) => reasons[b] - reasons[a])[0] ?? null;
  const mids = samples.map((s) => s.mid).filter((m): m is number => m !== null);
  return {
    sourceId,
    samples: n,
    anySide: n ? any / n : 0,
    bothSides: n ? both / n : 0,
    mid: mids.length ? mids.reduce((a, b) => a + b, 0) / mids.length : null,
    topReason: top,
  };
}

const balance = (s: CandidateScore) => (s.mid === null ? 1 : Math.abs(s.mid - 0.5));

export function pickUsuallyTradable(scores: CandidateScore[], count: number, minAnySide: number): { picked: CandidateScore[]; skipped: CandidateScore[] } {
  const passes = (s: CandidateScore) => s.samples > 0 && s.anySide >= minAnySide;
  const picked = scores
    .filter(passes)
    .sort((a, b) => balance(a) - balance(b) || b.anySide - a.anySide)
    .slice(0, Math.max(0, count));
  return { picked, skipped: scores.filter((s) => !passes(s)) };
}

export function summarize(snapshots: Snapshot[], target = 0.7): TradabilityReport {
  const shares: number[] = [];
  const bySeries = new Map<string, { samples: number; any: number; both: number; reasons: Record<ReasonKind, number> }>();
  for (const snap of snapshots) {
    if (snap.markets.length === 0) continue;
    let anyCount = 0;
    for (const m of snap.markets) {
      const any = m.yes.openable || m.no.openable;
      if (any) anyCount += 1;
      const key = seriesOf(m.sourceId);
      const row = bySeries.get(key) ?? { samples: 0, any: 0, both: 0, reasons: emptyReasons() };
      row.samples += 1;
      if (any) row.any += 1;
      if (m.yes.openable && m.no.openable) row.both += 1;
      countReasons([m.yes, m.no], row.reasons);
      bySeries.set(key, row);
    }
    shares.push(anyCount / snap.markets.length);
  }
  const counted = snapshots.filter((s) => s.markets.length > 0);
  return {
    snapshots: shares.length,
    fromMs: counted[0]?.t ?? null,
    toMs: counted[counted.length - 1]?.t ?? null,
    meanShareAnySide: shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : 0,
    minShareAnySide: shares.length ? Math.min(...shares) : 0,
    shareOfTimeAtLeast: shares.length ? shares.filter((s) => s >= target - 1e-9).length / shares.length : 0,
    target,
    series: [...bySeries.entries()]
      .map(([series, r]) => ({ series, marketSamples: r.samples, anySide: r.any / r.samples, bothSides: r.both / r.samples, reasons: r.reasons }))
      .sort((a, b) => a.anySide - b.anySide),
  };
}

export type ListingRule = { window: number; need: number; sameSide: boolean };

export function rulePasses(polls: MarketSample[], rule: ListingRule): boolean {
  if (polls.length < rule.window) return false;
  const last = polls.slice(-rule.window);
  const yes = last.filter((p) => p.yes.openable).length;
  const no = last.filter((p) => p.no.openable).length;
  const any = last.filter((p) => p.yes.openable || p.no.openable).length;
  return rule.sameSide ? Math.max(yes, no) >= rule.need : any >= rule.need;
}

export type RuleOutcome = { sourceId: string; series: string; polls: number; listed: boolean | null; laterAnySide: number | null };

export type SeriesRuleReport = { series: string; markets: number; listed: number; skipped: number; tooFew: number; laterListed: number | null; laterSkipped: number | null };

export type RuleEvaluation = {
  rule: ListingRule;
  markets: RuleOutcome[];
  series: SeriesRuleReport[];
  timeAtTarget: { asListed: number; underRule: number; polls: number; pollsUnderRule: number };
  rolling: { pass: number; fail: number; tradableAfterPass: number | null; tradableAfterFail: number | null };
};

const share = (xs: boolean[]) => (xs.length ? xs.filter(Boolean).length / xs.length : null);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function evaluateListingRule(snapshots: Snapshot[], rule: ListingRule, target = 0.7): RuleEvaluation {
  const ordered = [...snapshots].sort((a, b) => a.t - b.t);
  const timelines = new Map<string, MarketSample[]>();
  for (const snap of ordered) for (const m of snap.markets) timelines.set(m.sourceId, [...(timelines.get(m.sourceId) ?? []), m]);
  const tradable = (p: MarketSample) => p.yes.openable || p.no.openable;
  const markets: RuleOutcome[] = [];
  let pass = 0;
  let fail = 0;
  const afterPass: boolean[] = [];
  const afterFail: boolean[] = [];
  for (const [sourceId, polls] of timelines) {
    const listed = polls.length < rule.window ? null : rulePasses(polls.slice(0, rule.window), rule);
    markets.push({ sourceId, series: seriesOf(sourceId), polls: polls.length, listed, laterAnySide: share(polls.slice(rule.window).map(tradable)) });
    for (let i = rule.window; i < polls.length; i++) {
      const ok = rulePasses(polls.slice(i - rule.window, i), rule);
      if (ok) {
        pass++;
        afterPass.push(tradable(polls[i]!));
      } else {
        fail++;
        afterFail.push(tradable(polls[i]!));
      }
    }
  }
  const listedSet = new Set(markets.filter((m) => m.listed === true).map((m) => m.sourceId));
  const seen = new Map<string, number>();
  const atTarget: boolean[] = [];
  const atTargetUnderRule: boolean[] = [];
  for (const snap of ordered) {
    if (snap.markets.length === 0) continue;
    atTarget.push(snap.markets.filter(tradable).length / snap.markets.length >= target - 1e-9);
    const eligible = snap.markets.filter((m) => {
      const n = (seen.get(m.sourceId) ?? 0) + 1;
      seen.set(m.sourceId, n);
      return listedSet.has(m.sourceId) && n > rule.window;
    });
    if (eligible.length) atTargetUnderRule.push(eligible.filter(tradable).length / eligible.length >= target - 1e-9);
  }
  const bySeries = new Map<string, RuleOutcome[]>();
  for (const m of markets) bySeries.set(m.series, [...(bySeries.get(m.series) ?? []), m]);
  const later = (ms: RuleOutcome[]) => mean(ms.map((m) => m.laterAnySide).filter((v): v is number => v !== null));
  return {
    rule,
    markets: markets.sort((a, b) => a.series.localeCompare(b.series) || a.sourceId.localeCompare(b.sourceId)),
    series: [...bySeries.entries()]
      .map(([series, ms]) => ({
        series,
        markets: ms.length,
        listed: ms.filter((m) => m.listed === true).length,
        skipped: ms.filter((m) => m.listed === false).length,
        tooFew: ms.filter((m) => m.listed === null).length,
        laterListed: later(ms.filter((m) => m.listed === true)),
        laterSkipped: later(ms.filter((m) => m.listed === false)),
      }))
      .sort((a, b) => a.series.localeCompare(b.series)),
    timeAtTarget: { asListed: share(atTarget) ?? 0, underRule: share(atTargetUnderRule) ?? 0, polls: atTarget.length, pollsUnderRule: atTargetUnderRule.length },
    rolling: { pass, fail, tradableAfterPass: share(afterPass), tradableAfterFail: share(afterFail) },
  };
}
