import assert from "node:assert/strict";
import { test } from "node:test";
import { computeMarks } from "@solpred/common";
import { toSnapshot } from "./tradability-cli";
import { evaluateListingRule, pickUsuallyTradable, reasonKind, rulePasses, scoreCandidate, summarize, type BookSample, type MarketSample, type Snapshot } from "./tradability";

const CFG = { notionalUsd: 500, maxSpread: 0.04, minOpenPrice: 0.02, maxOpenPrice: 0.98, maxMarkDiscount: 0.03 };
const open = { openable: true, reason: null };
const thin = { openable: false, reason: "book holds $320 of bids, needs $500" };
const wide = { openable: false, reason: "spread 6.0c > 4.0c" };

test("each rejection the mark code produces is classified", () => {
  const deep = (price: number) => [{ price, size: 5_000 }];
  const [thinYes] = computeMarks([{ price: 0.5, size: 100 }], deep(0.49), CFG);
  assert.equal(reasonKind(thinYes.reason), "depth");
  const [wideYes] = computeMarks(deep(0.4), deep(0.5), CFG);
  assert.equal(reasonKind(wideYes.reason), "spread");
  assert.equal(reasonKind("thin book: selling $500 averages 3.3c below the best bid (max 3.0c)"), "impact");
  assert.equal(reasonKind("price 0.990 outside 0.02-0.98"), "price range");
  assert.equal(reasonKind("no asks"), "no asks");
  assert.equal(reasonKind("stale price"), "stale");
  assert.equal(reasonKind(undefined), "other");
});

test("a candidate's score counts polls where any side, or both, could open", () => {
  const polls: BookSample[] = [
    { yes: open, no: open, mid: 0.5 },
    { yes: open, no: thin, mid: 0.52 },
    { yes: thin, no: thin, mid: 0.54 },
    { yes: wide, no: thin, mid: null },
  ];
  const s = scoreCandidate("KXBTCD-A", polls);
  assert.equal(s.samples, 4);
  assert.equal(s.anySide, 0.5);
  assert.equal(s.bothSides, 0.25);
  assert.equal(s.topReason, "depth");
  assert.ok(Math.abs((s.mid ?? 0) - 0.52) < 1e-9);
});

test("only usually tradable strikes are listed, most balanced first; the rest are skipped with their reason", () => {
  const scores = [
    { sourceId: "A", samples: 6, anySide: 1, bothSides: 1, mid: 0.8, topReason: null },
    { sourceId: "B", samples: 6, anySide: 0.83, bothSides: 0.5, mid: 0.52, topReason: "depth" as const },
    { sourceId: "C", samples: 6, anySide: 0.5, bothSides: 0, mid: 0.5, topReason: "spread" as const },
    { sourceId: "D", samples: 0, anySide: 0, bothSides: 0, mid: null, topReason: null },
  ];
  const { picked, skipped } = pickUsuallyTradable(scores, 1, 0.8);
  assert.deepEqual(picked.map((s) => s.sourceId), ["B"]);
  assert.deepEqual(skipped.map((s) => s.sourceId), ["C", "D"]);
  assert.deepEqual(pickUsuallyTradable(scores, 5, 0.8).picked.map((s) => s.sourceId), ["B", "A"]);
});

test("the report gives the share of live markets with a tradable side over time, per series and overall", () => {
  const snaps: Snapshot[] = [
    { t: 1, markets: [{ sourceId: "KXBTCD-A", yes: open, no: open }, { sourceId: "KXSOLD-B", yes: thin, no: thin }] },
    { t: 2, markets: [{ sourceId: "KXBTCD-A", yes: open, no: thin }, { sourceId: "KXSOLD-B", yes: open, no: wide }] },
    { t: 3, markets: [] },
  ];
  const r = summarize(snaps, 0.7);
  assert.equal(r.snapshots, 2);
  assert.equal(r.meanShareAnySide, 0.75);
  assert.equal(r.minShareAnySide, 0.5);
  assert.equal(r.shareOfTimeAtLeast, 0.5);
  const sol = r.series.find((s) => s.series === "KXSOLD")!;
  assert.deepEqual([sol.marketSamples, sol.anySide, sol.bothSides], [2, 0.5, 0]);
  assert.equal(sol.reasons.depth, 2);
  assert.equal(sol.reasons.spread, 1);
  assert.equal(r.series[0]!.series, "KXSOLD");
});

test("recording counts only live markets before reduce-only, and a stale price closes both sides", () => {
  const now = 1_800_000_000_000;
  const side = { openable: true, reason: null };
  const snap = toSnapshot(
    [
      { sourceId: "KXBTCD-A", status: "Active", reduceOnlyTs: String(now / 1000 + 600), yes: side, no: side },
      { sourceId: "KXBTCD-B", status: "Active", reduceOnlyTs: String(now / 1000 - 1), yes: side, no: side },
      { sourceId: "KXBTCD-C", status: "Settled", reduceOnlyTs: "0", yes: side, no: side },
      { sourceId: "KXETHD-D", status: "Active", reduceOnlyTs: String(now / 1000 + 600), stale: true, yes: side, no: null },
    ],
    now,
  );
  assert.deepEqual(snap.markets.map((m) => m.sourceId), ["KXBTCD-A", "KXETHD-D"]);
  assert.deepEqual(snap.markets[1], { sourceId: "KXETHD-D", yes: { openable: false, reason: "stale price" }, no: { openable: false, reason: "stale price" } });
});

test("the listing rule needs the same side to pass enough polls, unlike the any-side variant", () => {
  const poll = (yes: boolean, no: boolean): MarketSample => ({ sourceId: "KXT-1", yes: { openable: yes }, no: { openable: no } });
  const alternating = [poll(true, false), poll(false, true), poll(true, false), poll(false, true), poll(true, false), poll(false, true)];
  assert.equal(rulePasses(alternating, { window: 6, need: 5, sameSide: false }), true);
  assert.equal(rulePasses(alternating, { window: 6, need: 5, sameSide: true }), false);
  const steady = [poll(true, false), poll(true, true), poll(true, false), poll(false, false), poll(true, false), poll(true, true)];
  assert.equal(rulePasses(steady, { window: 6, need: 5, sameSide: true }), true);
  assert.equal(rulePasses(steady.slice(0, 5), { window: 6, need: 5, sameSide: true }), false);
});

test("the evaluation lists by each market's first polls and compares what happened next", () => {
  const side = (o: boolean) => ({ openable: o, reason: o ? null : "book holds $10 of bids, needs $500" });
  const snaps: Snapshot[] = Array.from({ length: 10 }, (_, i) => ({
    t: i * 30_000,
    markets: [
      { sourceId: "KXBTCD-A", yes: side(true), no: side(i % 2 === 0) },
      { sourceId: "KXSOLD-B", yes: side(i % 2 === 0), no: side(i % 2 === 1) },
    ],
  }));
  const r = evaluateListingRule(snaps, { window: 6, need: 5, sameSide: true });
  const by = (id: string) => r.markets.find((m) => m.sourceId === id)!;
  assert.equal(by("KXBTCD-A").listed, true);
  assert.equal(by("KXSOLD-B").listed, false, "its sides take turns, so neither passes 5 of 6");
  assert.equal(by("KXSOLD-B").laterAnySide, 1, "yet one side was always open");
  assert.deepEqual(r.series.map((s) => [s.series, s.markets, s.listed, s.skipped]), [["KXBTCD", 1, 1, 0], ["KXSOLD", 1, 0, 1]]);
  const short = evaluateListingRule(snaps.slice(0, 4), { window: 6, need: 5, sameSide: true });
  assert.deepEqual(short.series.map((s) => s.tooFew), [1, 1], "fewer polls than the window is not a skip");
  assert.equal(r.timeAtTarget.asListed, 1);
  assert.equal(r.timeAtTarget.pollsUnderRule, 4);
  assert.equal(r.rolling.pass + r.rolling.fail, 8);
  const anySide = evaluateListingRule(snaps, { window: 6, need: 5, sameSide: false });
  assert.equal(anySide.markets.find((m) => m.sourceId === "KXSOLD-B")!.listed, true);
});
