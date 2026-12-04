import assert from "node:assert/strict";
import { test } from "node:test";
import samples from "../app/docs/api-examples.json";
import { priceLimit } from "./limits";

const slippageBps = (samples.config.body as { slippageBps: number }).slippageBps;

test("the limit sent with a trade is the price on screen plus the service's own tolerance, the larger of the slippage setting and half a cent", () => {
  assert.equal(slippageBps, 100, "the live service's setting, 3 Dec");
  assert.equal(priceLimit("open", 660_000n, slippageBps), 666_600n, "1% of 66¢ is more than half a cent");
  assert.equal(priceLimit("open", 40_089n, slippageBps), 45_089n, "at 4¢, half a cent is more than 1%");
  assert.equal(priceLimit("close", 290_884n, slippageBps), 285_884n, "at 29¢, half a cent is more than 1% too");
  assert.equal(priceLimit("close", 3_000n, slippageBps), 0n, "never below zero");
});
