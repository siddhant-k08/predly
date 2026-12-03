import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeConfigData } from "./accounts";
import { getConfigDecoder, getConfigEncoder, getConfigSize } from "./generated";

function encodedConfig(sideCapBps: number, minHoldSecs: number): Uint8Array {
  const blank = new Uint8Array(getConfigSize());
  const base = getConfigDecoder().decode(blank);
  return new Uint8Array(getConfigEncoder().encode({ ...base, maxLeverageBps: 40_000, marketCapBps: 500, sideCapBps, minHoldSecs }));
}

test("a config written by the current program reads its side cap and minimum hold", () => {
  const c = decodeConfigData(encodedConfig(300, 60));
  assert.deepEqual([c.maxLeverageBps, c.marketCapBps, c.sideCapBps, c.minHoldSecs], [40_000, 500, 300, 60]);
});

test("a config written before the side cap and minimum hold existed reads them as off", () => {
  const full = encodedConfig(300, 60);
  const old = full.slice(0, full.length - 6);
  const c = decodeConfigData(old);
  assert.deepEqual([c.maxLeverageBps, c.marketCapBps, c.sideCapBps, c.minHoldSecs], [40_000, 500, 0, 0]);
});
