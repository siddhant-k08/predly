import assert from "node:assert/strict";
import { test } from "node:test";
import {
  averageSellPrice,
  beyondDepthPrice,
  maxSharesWithin,
  sharesForProceeds,
  sizedPrice,
  sizeQuote,
  sortedBids,
  type BookLevel,
} from "./depth";

const BOOK: BookLevel[] = sortedBids([
  { price: 0.4, size: 2_000 },
  { price: 0.5, size: 400 },
  { price: 0.47, size: 1_000 },
  { price: 0.49, size: 600 },
  { price: 0.45, size: 0 },
]);
const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test("the book is sorted best first and empty levels are dropped", () => {
  assert.deepEqual(BOOK.map((l) => l.price), [0.5, 0.49, 0.47, 0.4]);
});

test("the reference sale walks the bids by proceeds", () => {
  close(sharesForProceeds(BOOK, 500)!, 400 + 600 + 6 / 0.47);
  assert.equal(sharesForProceeds(BOOK, 5_000), null);
  close(averageSellPrice(BOOK, sharesForProceeds(BOOK, 500)!, 0), 500 / (1_000 + 6 / 0.47));
});

test("trades up to the reference size pay no impact", () => {
  const q = sizeQuote(BOOK, 500, 800, 0.03)!;
  assert.equal(q.impact, 0);
  assert.equal(q.withinLimit, true);
  assert.equal(sizedPrice("open", 493_697n, q.impact), 493_697n);
});

test("a larger trade pays the extra impact of its own size: golden values", () => {
  const q = sizeQuote(BOOK, 500, 2_000, 0.03)!;
  close(q.average, 0.482);
  close(q.impact, 500 / (1_000 + 6 / 0.47) - 0.482);
  assert.equal(q.withinDepth, true);
  assert.equal(q.withinLimit, true);
  assert.equal(sizedPrice("open", 493_697n, q.impact), 505_395n);
  assert.equal(sizedPrice("close", 493_697n, q.impact), 481_999n);
});

test("an open beyond the impact limit or the book is flagged; a close beyond the book uses the price below its last bid", () => {
  const deep = sizeQuote(BOOK, 500, 4_000, 0.03)!;
  close(deep.average, 0.441);
  assert.equal(deep.withinDepth, true);
  assert.equal(deep.withinLimit, false);
  close(beyondDepthPrice(BOOK, 0.03), 0.37);
  const beyond = sizeQuote(BOOK, 500, 5_000, 0.03)!;
  close(beyond.average, (964 + 800 + 1_000 * 0.37) / 5_000);
  assert.equal(beyond.withinDepth, false);
});

test("the largest size within the limit averages exactly the limit below the best bid", () => {
  const max = maxSharesWithin(BOOK, 0.03);
  close(max, 2_000 + 24 / 0.07, 1e-6);
  close(averageSellPrice(BOOK, max, 0), 0.47, 1e-9);
  assert.equal(sizeQuote(BOOK, 500, max, 0.03)!.withinLimit, true);
  assert.equal(sizeQuote(BOOK, 500, max + 1, 0.03)!.withinLimit, false);
  assert.equal(maxSharesWithin([], 0.03), 0);
  close(maxSharesWithin(BOOK, 0.5), 4_000);
});

test("prices stay inside the program's range", () => {
  assert.equal(sizedPrice("open", 999_000n, 0.01), 999_999n);
  assert.equal(sizedPrice("close", 5_000n, 0.01), 1n);
  assert.equal(sizeQuote([], 500, 10, 0.03), null);
});
