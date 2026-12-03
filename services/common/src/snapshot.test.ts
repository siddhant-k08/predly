import assert from "node:assert/strict";
import { test } from "node:test";
import { SourcePhase } from "@solpred/sdk";
import { snapshotFrom } from "./snapshot";

test("the snapshot records both marks, the source prices, the book time and the source state", () => {
  const s = snapshotFrom({
    status: "Active",
    priceTs: 1_700_000_000,
    yes: { mark: "310000", index: "320000", tradable: true },
    no: { mark: "670000", index: "680000", tradable: true },
    source: { status: "open", result: null },
  });
  assert.deepEqual(s, { mark: [310_000n, 670_000n], index: [320_000n, 680_000n], priceTs: 1_700_000_000n, phase: SourcePhase.Open });
});

test("a missing price is 0, a missing source price falls back to the mark, and an unknown source is open", () => {
  const s = snapshotFrom({ status: "Active", priceTs: 5, yes: { mark: "400000", tradable: true }, no: { mark: null, tradable: false } });
  assert.deepEqual([s.mark, s.index, s.phase], [[400_000n, 0n], [400_000n, 0n], SourcePhase.Open]);
  const closed = snapshotFrom({ status: "Active", priceTs: 5, yes: { mark: null, tradable: false }, no: { mark: null, tradable: false }, source: { status: "closed", result: null } });
  assert.equal(closed.phase, SourcePhase.Closed);
});
