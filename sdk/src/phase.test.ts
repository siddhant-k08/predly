import assert from "node:assert/strict";
import { test } from "node:test";
import { SourcePhase } from "./generated";
import { resultSnapshot, sourcePhaseOf } from "./phase";

test("an adapter's status maps to the snapshot's source phase", () => {
  assert.equal(sourcePhaseOf("upcoming"), SourcePhase.Upcoming);
  assert.equal(sourcePhaseOf("open"), SourcePhase.Open);
  assert.equal(sourcePhaseOf("closed"), SourcePhase.Closed);
  assert.equal(sourcePhaseOf("resolved", 0), SourcePhase.ResolvedYes);
  assert.equal(sourcePhaseOf("resolved", 1), SourcePhase.ResolvedNo);
  assert.equal(sourcePhaseOf("voided"), SourcePhase.Voided);
});

test("a result needs a valid winner; anything unknown is treated as closed, never as a result", () => {
  assert.equal(sourcePhaseOf("resolved"), SourcePhase.Closed);
  assert.equal(sourcePhaseOf("resolved", 2), SourcePhase.Closed);
  assert.equal(sourcePhaseOf("settling?"), SourcePhase.Closed);
});

test("a result snapshot marks the winner at $1 and the loser at $0", () => {
  assert.deepEqual(resultSnapshot(SourcePhase.ResolvedYes).mark, [1_000_000n, 0n]);
  assert.deepEqual(resultSnapshot(SourcePhase.ResolvedNo).mark, [0n, 1_000_000n]);
  assert.deepEqual(resultSnapshot(SourcePhase.Voided).mark, [0n, 0n]);
});
