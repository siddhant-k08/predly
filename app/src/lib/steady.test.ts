import assert from "node:assert/strict";
import { test } from "node:test";
import { closedNote, formatReason, nextFails, steadySide, type Fails } from "./steady";
import type { MarketDto, OutcomeMarkDto } from "./types";

const NOW = 1_800_000_000;
const THIN = "$320 of bids, needs $500";

function side(openable: boolean, reason: string | null = openable ? null : THIN): OutcomeMarkDto {
  return { mark: "500000", bestBid: 0.49, bestAsk: 0.51, spread: 0.02, bidDepthUsd: openable ? 900 : 320, tradable: true, openable, reason };
}

function market(over: Partial<MarketDto> = {}): MarketDto {
  return {
    address: "M1", source: 1, sourceId: "KXBTCD-X", status: "Active", winningOutcome: 0,
    closeTs: String(NOW + 7_200), reduceOnlyTs: String(NOW + 3_600), settleDeadline: "0", createdTs: "0", resolvedTs: "0",
    reserved: "0", openInterest: "0", openPositions: 0, title: "BTC above 100k", yesLabel: "above", noLabel: "below",
    sourceStatus: "open", url: null, apiUrl: null, group: null, priceTs: NOW, stale: false,
    yes: side(true), no: side(true), error: null,
    ...over,
  };
}

function run(checks: MarketDto[][]): Fails {
  let fails: Fails | null = null;
  for (const markets of checks) fails = nextFails(fails, markets, NOW);
  return fails ?? new Map();
}

test("a side that fails on first sight is greyed at once, with its reason", () => {
  const m = market({ no: side(false) });
  const fails = run([[m]]);
  assert.deepEqual(steadySide(fails, m, "yes", NOW), { open: true, reason: null });
  assert.deepEqual(steadySide(fails, m, "no", NOW), { open: false, reason: "Thin Kalshi book: $320 of bids, needs $500" });
});

test("one failed check keeps a side open; the second in a row greys it; a pass reopens it at once", () => {
  const ok = market();
  const thin = market({ yes: side(false) });
  assert.equal(steadySide(run([[ok], [thin]]), thin, "yes", NOW).open, true);
  assert.equal(steadySide(run([[ok], [thin], [thin]]), thin, "yes", NOW).open, false);
  assert.equal(steadySide(run([[ok], [thin], [ok], [thin]]), thin, "yes", NOW).open, true);
  assert.equal(steadySide(run([[ok], [thin], [thin], [ok]]), ok, "yes", NOW).open, true);
});

test("market-wide states close both sides with the same reason", () => {
  const reduceOnly = market({ reduceOnlyTs: String(NOW - 1) });
  const fails = run([[reduceOnly]]);
  const yes = steadySide(fails, reduceOnly, "yes", NOW);
  const no = steadySide(fails, reduceOnly, "no", NOW);
  assert.deepEqual([yes, no], [{ open: false, reason: "Reduce-only" }, { open: false, reason: "Reduce-only" }]);
  assert.equal(closedNote(yes, no), "Reduce-only");
  const stale = market({ stale: true });
  assert.equal(steadySide(run([[stale]]), stale, "no", NOW).reason, "Price delayed");
});

test("the note names each closed side", () => {
  const m = market({ yes: side(false, "spread 6.0c > 4.0c"), no: side(false) });
  const fails = run([[m]]);
  assert.equal(closedNote(steadySide(fails, m, "yes", NOW), steadySide(fails, m, "no", NOW)), "YES: Spread 6¢, max 4¢ · NO: Thin Kalshi book: $320 of bids, needs $500");
  const one = market({ no: side(false, "spread 5c > 4c") });
  const f1 = run([[one]]);
  assert.equal(closedNote(steadySide(f1, one, "yes", NOW), steadySide(f1, one, "no", NOW)), "NO: Spread 5¢, max 4¢");
  assert.equal(closedNote({ open: true, reason: null }, { open: true, reason: null }), null);
});

test("reasons read as plain text", () => {
  const m = market();
  assert.equal(formatReason(m, "mark discount 3.5c > 3c"), "Mark discount 3.5¢ > 3¢");
  assert.equal(formatReason(m, null), "Waiting for a price");
});

test("a market paused for data rights shows the pause on both sides, never a book reason", () => {
  const paused = market({ paused: "rights pending", yes: null, no: null, priceTs: null });
  const fails = run([[paused]]);
  assert.deepEqual(steadySide(fails, paused, "yes", NOW), { open: false, reason: "Trading paused" });
  assert.deepEqual(steadySide(fails, paused, "no", NOW), { open: false, reason: "Trading paused" });
  assert.equal(closedNote(steadySide(fails, paused, "yes", NOW), steadySide(fails, paused, "no", NOW)), "Trading paused");
  const settled = market({ paused: "rights pending", status: "Settled" });
  assert.deepEqual(steadySide(run([[settled]]), settled, "yes", NOW), { open: false, reason: "Resolved" });
});
