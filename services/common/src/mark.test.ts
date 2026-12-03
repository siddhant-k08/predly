import assert from "node:assert/strict";
import { test } from "node:test";
import { averageSellPrice, sharesForProceeds, sortedBids } from "@solpred/sdk";
import { computeMarks, computeOutcomeMark } from "./mark";
import { mapKalshiStatus } from "./sources/kalshi";
import { kalshiSlug } from "./sources/kalshi";
import { ManualAdapter } from "./sources/manual";

const cfg = { notionalUsd: 500, maxSpread: 0.04, minOpenPrice: 0.02, maxOpenPrice: 0.98, maxMarkDiscount: 0.03 };

test("deep book: mark equals the best bid", () => {
  const m = computeOutcomeMark([{ price: 0.51, size: 7934 }, { price: 0.5, size: 3031 }], [{ price: 0.48, size: 5161 }], cfg);
  assert.equal(m.mark, 510_000n);
  assert.equal(m.tradable, true);
  assert.equal(m.openable, true);
  assert.equal(m.bestAsk?.toFixed(2), "0.52");
});

test("one large fake bid cannot set the mark", () => {
  const bids = [{ price: 0.6, size: 16.67 }, { price: 0.4, size: 5_000 }];
  const m = computeOutcomeMark(bids, [{ price: 0.55, size: 1000 }], cfg);
  assert.ok(m.mark! > 400_000n && m.mark! < 405_000n, String(m.mark));
  assert.equal(m.bestBid, 0.6);
});

test("thin book is not tradable", () => {
  const m = computeOutcomeMark([{ price: 0.5, size: 100 }], [{ price: 0.49, size: 1000 }], cfg);
  assert.equal(m.mark, null);
  assert.equal(m.tradable, false);
  assert.match(m.reason!, /needs \$500/);
});

test("wide spread and extreme prices are tradable but not openable", () => {
  const wide = computeOutcomeMark([{ price: 0.4, size: 5000 }], [{ price: 0.5, size: 5000 }], cfg);
  assert.equal(wide.tradable, true);
  assert.equal(wide.openable, false);
  const extreme = computeOutcomeMark([{ price: 0.99, size: 5000 }], [{ price: 0.005, size: 5000 }], cfg);
  assert.equal(extreme.openable, false);
});

test("thin top of book: still marks closes and liquidations, but blocks new positions", () => {
  const m = computeOutcomeMark([{ price: 0.27, size: 100 }, { price: 0.2, size: 5_000 }], [{ price: 0.71, size: 5_000 }], cfg);
  assert.ok(m.mark! > 200_000n && m.mark! < 210_000n, String(m.mark));
  assert.equal(m.tradable, true);
  assert.equal(m.openable, false);
  assert.match(m.reason!, /thin book: selling \$500 averages 6\.\dc below the best bid \(max 3\.0c\)/);
});

test("depth rule boundary: a mark 3c under the best bid is openable, 4c is not", () => {
  const at3 = computeOutcomeMark([{ price: 0.53, size: 1 }, { price: 0.5, size: 5_000 }], [{ price: 0.46, size: 5_000 }], cfg);
  assert.equal(at3.openable, true, at3.reason);
  const at4 = computeOutcomeMark([{ price: 0.54, size: 1 }, { price: 0.5, size: 5_000 }], [{ price: 0.46, size: 5_000 }], cfg);
  assert.equal(at4.tradable, true);
  assert.equal(at4.openable, false);
  assert.match(at4.reason!, /thin book/);
});

test("a book deep at the top stays openable", () => {
  const m = computeOutcomeMark([{ price: 0.5, size: 600 }, { price: 0.48, size: 5_000 }], [{ price: 0.48, size: 5_000 }], cfg);
  assert.ok(m.mark! >= 490_000n && m.mark! < 500_000n, String(m.mark));
  assert.equal(m.openable, true, m.reason);
});

test("both outcomes", () => {
  const [yes, no] = computeMarks([{ price: 0.3, size: 5000 }], [{ price: 0.69, size: 5000 }], cfg);
  assert.equal(yes.mark, 300_000n);
  assert.equal(no.mark, 690_000n);
});

test("kalshi slugs match kalshi.com URLs", () => {
  assert.equal(kalshiSlug("Bitcoin price Above/below"), "bitcoin-price-abovebelow");
});

test("kalshi status mapping", () => {
  assert.deepEqual(mapKalshiStatus("active"), { status: "open" });
  assert.deepEqual(mapKalshiStatus("closed"), { status: "closed" });
  assert.deepEqual(mapKalshiStatus("determined", "yes"), { status: "closed" });
  assert.deepEqual(mapKalshiStatus("finalized", "yes"), { status: "resolved", result: 0 });
  assert.deepEqual(mapKalshiStatus("finalized", "no"), { status: "resolved", result: 1 });
  assert.deepEqual(mapKalshiStatus("finalized", ""), { status: "voided" });
});

test("test-fixture source produces a tradable book", async () => {
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(`${tmpdir()}/manual-`);
  const file = `${dir}/m.json`;
  writeFileSync(file, JSON.stringify({ T: { title: "t", price: 0.42, closeTime: 2_000_000_000 } }));
  const a = new ManualAdapter(file);
  const books = await a.fetchBooks("T");
  const [yes, no] = computeMarks(books.yes, books.no, cfg);
  assert.equal(yes.mark, 415_000n);
  assert.equal(no.mark, 575_000n);
  assert.equal(yes.openable, true);
});

test("the $500 mark is the SDK's reference sale price, and the sorted bids ride along for size pricing", () => {
  const yes = [{ price: 0.5, size: 400 }, { price: 0.49, size: 600 }, { price: 0.47, size: 1_000 }, { price: 0.4, size: 2_000 }];
  const no = [{ price: 0.49, size: 5_000 }];
  const cfg = { notionalUsd: 500, maxSpread: 0.04, minOpenPrice: 0.02, maxOpenPrice: 0.98, maxMarkDiscount: 0.03 };
  const [m] = computeMarks(yes, no, cfg);
  const ref = sharesForProceeds(sortedBids(yes), 500)!;
  assert.equal(m.mark, BigInt(Math.floor(averageSellPrice(sortedBids(yes), ref, 0) * 1e6 + 1e-6)));
  assert.deepEqual(m.bids?.map((l) => l.price), [0.5, 0.49, 0.47, 0.4]);
});
