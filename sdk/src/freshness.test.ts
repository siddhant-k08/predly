import assert from "node:assert/strict";
import { test } from "node:test";
import { priceFreshness, stalePriceMessage } from "./freshness";

test("a recent snapshot is fresh", () => {
  assert.deepEqual(priceFreshness(1_000, 20, 1_005.9), { stale: false, ageSecs: 5 });
});

test("a snapshot exactly at the limit is still fresh; one second more is stale", () => {
  assert.deepEqual(priceFreshness(1_000, 20, 1_020), { stale: false, ageSecs: 20 });
  assert.deepEqual(priceFreshness(1_000, 20, 1_021), { stale: true, ageSecs: 21 });
});

test("no snapshot at all is stale", () => {
  assert.deepEqual(priceFreshness(null, 20, 1_000), { stale: true, ageSecs: null });
  assert.deepEqual(priceFreshness(undefined, 20, 1_000), { stale: true, ageSecs: null });
  assert.deepEqual(priceFreshness(0, 20, 1_000), { stale: true, ageSecs: null });
});

test("clock skew (snapshot slightly in the future) counts as fresh", () => {
  assert.deepEqual(priceFreshness(1_002, 20, 1_000), { stale: false, ageSecs: 0 });
});

test("messages say what is blocked, why, and that it clears by itself", () => {
  assert.equal(
    stalePriceMessage("Kalshi", 45, "open"),
    "New positions are paused: Kalshi prices have not updated for 45s. This clears on its own when Kalshi responds again.",
  );
  assert.equal(
    stalePriceMessage("Kalshi", 600, "close"),
    "Closing needs a live price: Kalshi prices have not updated for 10 min. This clears on its own when Kalshi responds again.",
  );
  assert.match(stalePriceMessage("Kalshi", null, "trade"), /^Trading needs a live price: no live price from Kalshi yet\./);
});
