import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { maxLeverageBpsAt, vaultMath } from "@solpred/sdk";
import { marketParams } from "./risk";
import type { ConfigParamsDto } from "./types";

const recorded = JSON.parse(readFileSync(new URL("../app/docs/config-snapshot.json", import.meta.url), "utf8")) as { params: ConfigParamsDto };
const params = recorded.params;
const thin = { maxLeverageBps: 15_000, entryMarginBps: 6_600, maintMarginBps: 4_000, marketCapBps: 200, liqTargetBps: 6_000 };
const closeTs = "1796500000";
const now = 1796400000;

test("the trade panel offers each market the leverage its tier allows", () => {
  assert.equal(maxLeverageBpsAt(marketParams(params, { risk: null }), closeTs, now), 40_000);
  assert.equal(maxLeverageBpsAt(marketParams(params, { risk: thin }), closeTs, now), 15_000);
});

test("the same position shows a higher liquidation price in a tier with a higher maintenance margin", () => {
  const o = vaultMath.openAmounts(100_000_000n, 15_000n, 500_000n, BigInt(params.openFeeBps));
  const at = (p: ConfigParamsDto) =>
    vaultMath.liquidationPrice(o.margin, o.shares, 500_000n, BigInt(p.maintMarginBps), 0n, vaultMath.liqFloorOf(p, 500_000n));
  const deep = at(marketParams(params, undefined));
  const strict = at(marketParams(params, { risk: thin }));
  assert.ok(strict > deep, `${strict} should be above ${deep}`);
});

test("a market without tier settings uses the global ones unchanged", () => {
  assert.equal(marketParams(params, { risk: undefined }), params);
  assert.equal(marketParams(undefined, { risk: thin }), undefined);
});
