import assert from "node:assert/strict";
import { test } from "node:test";
import { stalePortfolioMark } from "./freshness";

// Price and execution timestamps from the first PositionOpened event in
// services/indexer/src/fixtures-owner-history.json (devnet slot 528960033).
const priceTs = 1796285518;
const observed = 1796285524;
const market = { priceTs, priceAgeSecs: observed - priceTs, stale: false };

test("a failed refresh invalidates a cached mark and a successful refresh restores it", () => {
  assert.equal(stalePortfolioMark(market, 20, observed * 1000, observed, false), false);
  assert.equal(stalePortfolioMark(market, 20, observed * 1000, observed + 1, true), true);
  assert.equal(stalePortfolioMark(market, 20, observed * 1000, observed + 1, false), false);
});

test("a cached mark expires using the reported age and elapsed browser time", () => {
  const received = observed + 3600;
  assert.equal(stalePortfolioMark(market, 20, received * 1000, received + 14, false), false);
  assert.equal(stalePortfolioMark(market, 20, received * 1000, received + 15, false), true);
  assert.equal(stalePortfolioMark({ ...market, stale: true }, 20, received * 1000, received, false), true);
  assert.equal(stalePortfolioMark({ priceTs }, 20, observed * 1000, priceTs + 21, false), true);
});
