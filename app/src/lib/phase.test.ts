import assert from "node:assert/strict";
import { test } from "node:test";
import { RESULT_PRICE, sideResult } from "./phase";

const settledNo = { status: "Settled" as const, winningOutcome: 1 };
const voided = { status: "Voided" as const, winningOutcome: 255 };
const active = { status: "Active" as const, winningOutcome: 255 };

test("a resolved market shows its result instead of its last live price; an open one shows none", () => {
  assert.deepEqual([sideResult(settledNo, 0), sideResult(settledNo, 1)], ["lost", "won"], "KXSOLD-26DEC0318-T69.9999, settled NO on devnet");
  assert.deepEqual([RESULT_PRICE.lost, RESULT_PRICE.won], ["0¢", "100¢"]);
  assert.deepEqual([sideResult(voided, 0), sideResult(voided, 1)], ["void", "void"]);
  assert.equal(sideResult(active, 0), null);
  assert.equal(sideResult({ status: "Settling", winningOutcome: 0 }, 0), "won", "paying out: the result is already known");
  assert.equal(sideResult({ status: "Closed", winningOutcome: 255 }, 0), null, "awaiting the result");
});
