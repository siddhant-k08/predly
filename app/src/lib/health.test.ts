import assert from "node:assert/strict";
import { test } from "node:test";
import { vaultMath } from "@solpred/sdk";
import { event, field, PARAMS_THEN, type Ev } from "../app/docs/examples";

const b = (e: Ev, key: string) => BigInt(field(e, key));

test("the position card's liquidation flag matches a real devnet liquidation that the floor line triggered", () => {
  const open = event("journey", "PositionOpened");
  const liq = event("journey", "PositionLiquidated", 0);
  const pos = {
    shares: b(open, "shares"),
    entryPrice: b(open, "entryPrice"),
    notional: b(open, "notional"),
    margin: b(open, "margin"),
    openFee: b(open, "openFee"),
    holdingFeePaid: 0n,
    lastFeeTs: b(open, "ts"),
  };
  assert.deepEqual([pos.shares, pos.margin], [b(liq, "shares"), b(liq, "margin")], "nothing happened to the position between the open and the liquidation");
  const at = b(liq, "ts");
  const health = vaultMath.positionHealth(pos, b(liq, "markPrice"), at, PARAMS_THEN);
  assert.equal(health.accruedHoldingFee, b(liq, "holdingFee"));
  assert.equal(health.equity, b(liq, "equity"));
  assert.equal(health.liquidatable, true, "the program liquidated the position at this mark");
  assert.ok(health.marginRatioBps > BigInt(PARAMS_THEN.maintMarginBps), "with its margin ratio still above maintenance, so a bar drawn from that ratio alone showed it as safe");
  assert.equal(vaultMath.positionHealth(pos, health.liquidationPrice, at, PARAMS_THEN).liquidatable, true);
  assert.equal(vaultMath.positionHealth(pos, health.liquidationPrice + 1n, at, PARAMS_THEN).liquidatable, false);
});
