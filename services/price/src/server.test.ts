import assert from "node:assert/strict";
import { test } from "node:test";
import type { Address } from "@solana/kit";
import { computeMarks } from "@solpred/common";
import { MarketStatus, type Market } from "@solpred/sdk";
import { marketJson } from "./server";
import type { MarketView } from "./tracker";

const cfg = { notionalUsd: 500, maxSpread: 0.04, minOpenPrice: 0.02, maxOpenPrice: 0.98, maxMarkDiscount: 0.03 };
const [yes, no] = computeMarks([{ price: 0.5, size: 5_000 }], [{ price: 0.48, size: 5_000 }], cfg);

function view(priceTs: number | null, status = MarketStatus.Active): MarketView {
  const onchain = { source: 1, sourceId: "KXTEST-1", status, closeTs: 2_000_000_000n, reduceOnlyTs: 1_999_999_700n } as unknown as Market;
  return {
    address: "11111111111111111111111111111111" as Address,
    onchain,
    marks: priceTs === null ? undefined : { yes, no, priceTs, fetchedAt: priceTs * 1000 },
  };
}

test("a fresh snapshot is tradable", () => {
  const m = marketJson(view(1_000), 20, 1_010);
  assert.equal(m.stale, false);
  assert.equal(m.priceAgeSecs, 10);
  assert.equal(m.yes?.openable, true);
  assert.equal(m.no?.tradable, true);
});

test("a stale snapshot blocks opening and closing on both sides, with the reason", () => {
  const m = marketJson(view(1_000), 20, 1_045);
  assert.equal(m.stale, true);
  assert.equal(m.priceAgeSecs, 45);
  for (const side of [m.yes, m.no]) {
    assert.equal(side?.openable, false);
    assert.equal(side?.tradable, false);
    assert.equal(side?.reason, "no price update from Kalshi for 45s");
  }
  assert.equal(m.yes?.mark, yes.mark);
});

test("no snapshot yet is stale", () => {
  const m = marketJson(view(null), 20, 1_000);
  assert.equal(m.stale, true);
  assert.equal(m.priceAgeSecs, null);
  assert.equal(m.yes, null);
});

test("markets that are not open are never reported stale", () => {
  const m = marketJson(view(1_000, MarketStatus.Closed), 20, 9_999);
  assert.equal(m.stale, false);
});

test("trades are priced at the worse of the guarded and live mark for the trader", () => {
  const v = view(1_000);
  v.marks!.yes = { ...v.marks!.yes, mark: 550_000n, rawMark: 700_000n };
  const m = marketJson(v, 20, 1_001);
  assert.equal(m.yes?.mark, 550_000n);
  assert.equal(m.yes?.rawMark, 700_000n);
  assert.equal(m.yes?.openPrice, 700_000n);
  assert.equal(m.yes?.closePrice, 550_000n);
});

test("the market data reports the phase now: Active turns ReduceOnly at reduce_only_ts", () => {
  assert.equal(marketJson(view(1_000), 20, 1_010).status, "Active");
  assert.equal(marketJson(view(1_999_999_690), 20, 1_999_999_700).status, "ReduceOnly");
  assert.equal(marketJson(view(1_000, MarketStatus.Settling), 20, 1_010).status, "Settling");
});

test("each side reports its book and the largest size that can open within the impact limit", () => {
  const book = [{ price: 0.5, size: 400 }, { price: 0.49, size: 600 }, { price: 0.47, size: 1_000 }, { price: 0.4, size: 2_000 }];
  const [deepYes, deepNo] = computeMarks(book, [{ price: 0.49, size: 50_000 }], cfg);
  const v = { ...view(1_000), marks: { yes: deepYes, no: deepNo, priceTs: 1_000, fetchedAt: 1_000_000 } };
  const sizing = { notionalUsd: 500, maxMarkDiscount: 0.03 };
  const m = marketJson(v, 20, 1_010, sizing);
  assert.deepEqual(m.yes?.bids, [[0.5, 400], [0.49, 600], [0.47, 1_000], [0.4, 2_000]]);
  const shares = 2_000 + 24 / 0.07;
  const impact = 500 / (1_000 + 6 / 0.47) - 0.47;
  const price = Number(deepYes.mark) + Math.ceil(impact * 1e6 - 1e-6);
  assert.equal(m.yes?.maxOpenNotional, Math.floor((shares * price) / 1e6));
  assert.equal(marketJson(v, 20, 1_010).yes?.maxOpenNotional, null);
  assert.equal(marketJson(v, 20, 1_045, sizing).yes?.maxOpenNotional, null, "no size while the price is stale");
});
