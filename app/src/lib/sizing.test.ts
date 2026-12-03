import assert from "node:assert/strict";
import { test } from "node:test";
import { priceForSize } from "./sizing";
import type { OutcomeMarkDto } from "./types";

const side: OutcomeMarkDto = {
  mark: "493697", bestBid: 0.5, bestAsk: 0.51, spread: 0.01, bidDepthUsd: 1_764, tradable: true, openable: true, reason: null,
  maxOpenNotional: 1_184, bids: [[0.5, 400], [0.49, 600], [0.47, 1_000], [0.4, 2_000]],
};

test("the app prices a size exactly as the price service does", () => {
  assert.deepEqual(priceForSize("open", side, 493_697n, 800_000_000n, 500, 0.03), { price: 493_697n, impact: 0n, tooLarge: false });
  assert.deepEqual(priceForSize("open", side, 493_697n, 2_000_000_000n, 500, 0.03), { price: 505_395n, impact: 11_698n, tooLarge: false });
  assert.deepEqual(priceForSize("close", side, 493_697n, 2_000_000_000n, 500, 0.03), { price: 481_999n, impact: 11_698n, tooLarge: false });
  assert.equal(priceForSize("open", side, 493_697n, 4_000_000_000n, 500, 0.03)?.tooLarge, true);
  assert.equal(priceForSize("close", side, 493_697n, 4_000_000_000n, 500, 0.03)?.tooLarge, false);
});

test("without a book or settings there is no sized price, and the panel falls back to the quoted price", () => {
  assert.equal(priceForSize("open", { ...side, bids: [] }, 493_697n, 1n, 500, 0.03), null);
  assert.equal(priceForSize("open", side, 493_697n, 1n, undefined, 0.03), null);
  assert.equal(priceForSize("open", null, 493_697n, 1n, 500, 0.03), null);
});
