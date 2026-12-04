import assert from "node:assert/strict";
import { test } from "node:test";
import { marketFreshness, stalePortfolioMark } from "./freshness";
import samples from "../app/docs/api-examples.json";
import type { MarketDto } from "./types";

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

test("a device clock a minute fast or slow doesn't change whether a real market's price is stale", () => {
  const live = (samples.markets.body as unknown as MarketDto[])[0]!;
  assert.deepEqual([live.status, live.stale, live.priceAgeSecs], ["Active", false, 1], "devnet /markets, 3 Dec 21:52 UTC");
  const serverNow = live.priceTs! + live.priceAgeSecs!;
  for (const skew of [60, -60]) {
    const receivedAt = (serverNow + skew) * 1000;
    const at = (secsAfter: number) => receivedAt / 1000 + secsAfter;
    assert.equal(marketFreshness({ ...live, receivedAt }, 20, at(2)).stale, false, `${skew}s skew, 2 s after the answer`);
    assert.equal(marketFreshness({ ...live, receivedAt }, 20, at(19)).stale, false, `${skew}s skew, 19 s after`);
    assert.equal(marketFreshness({ ...live, receivedAt }, 20, at(20)).stale, true, `${skew}s skew, 20 s after: older than the 20 s limit`);
  }
  assert.equal(marketFreshness(live, 20, serverNow + 60).stale, true, "without the receipt time the device clock decides, as before");
});
