import assert from "node:assert/strict";
import { test } from "node:test";
import { executionPrice, MarkGuard, median } from "./guard";

const c = (cents: number) => BigInt(Math.round(cents * 10_000));
const guard = () => new MarkGuard({ samples: 3, maxMove: c(5), resetAfterSecs: 20 });
const feed = (g: MarkGuard, marks: (number | null)[], stepMs = 3_000, startMs = 0) =>
  marks.map((m, i) => g.update(m === null ? null : c(m), startMs + i * stepMs));

test("median of an odd and an even count", () => {
  assert.equal(median([c(30), c(10), c(20)]), c(20));
  assert.equal(median([c(10), c(20)]), c(15));
  assert.equal(median([c(42)]), c(42));
});

test("the first snapshot is taken as is", () => {
  assert.deepEqual(feed(guard(), [56.22]), [c(56.22)]);
});

test("one odd snapshot does not move the mark (the 8.8c dip seen on the SOL NO book)", () => {
  const out = feed(guard(), [20.5, 20.6, 8.79, 20.5, 20.7, 20.7]);
  assert.deepEqual(out, [c(20.5), c(20.55), c(20.5), c(20.5), c(20.5), c(20.7)]);
  assert.ok(out.every((m) => m! >= c(20.5)));
});

test("a sustained jump is followed at no more than 5c per snapshot", () => {
  const out = feed(guard(), [50, 50, 50, 70, 70, 70, 70, 70]);
  assert.deepEqual(out, [c(50), c(50), c(50), c(50), c(55), c(60), c(65), c(70)]);
});

test("falls are capped the same way", () => {
  const out = feed(guard(), [60, 60, 30, 30, 30, 30]);
  assert.deepEqual(out, [c(60), c(60), c(60), c(55), c(50), c(45)]);
});

test("no live mark resets the guard; the next mark is taken as is", () => {
  const out = feed(guard(), [40, 40, null, 70]);
  assert.deepEqual(out, [c(40), c(40), null, c(70)]);
});

test("a gap longer than the reset window starts afresh", () => {
  const g = guard();
  g.update(c(40), 0);
  g.update(c(40), 3_000);
  assert.equal(g.update(c(70), 3_000 + 21_000), c(70));
});

test("a gap within the window keeps smoothing and the cap", () => {
  const g = guard();
  g.update(c(40), 0);
  g.update(c(40), 3_000);
  assert.equal(g.update(c(70), 3_000 + 19_000), c(40));
});

test("samples = 1 and a wide cap turn the guard off", () => {
  const g = new MarkGuard({ samples: 1, maxMove: c(100), resetAfterSecs: 20 });
  assert.deepEqual(feed(g, [50, 8, 92]), [c(50), c(8), c(92)]);
});

test("trades execute at the worse price for the trader", () => {
  assert.equal(executionPrice("open", { mark: c(55), rawMark: c(70) }), c(70));
  assert.equal(executionPrice("close", { mark: c(55), rawMark: c(70) }), c(55));
  assert.equal(executionPrice("open", { mark: c(45), rawMark: c(30) }), c(45));
  assert.equal(executionPrice("close", { mark: c(45), rawMark: c(30) }), c(30));
  assert.equal(executionPrice("open", { mark: null, rawMark: c(30) }), null);
});

test("rejects settings that would disable the guard by accident", () => {
  assert.throws(() => new MarkGuard({ samples: 0, maxMove: c(5), resetAfterSecs: 20 }), /SAMPLES/);
  assert.throws(() => new MarkGuard({ samples: 3, maxMove: 0n, resetAfterSecs: 20 }), /MAX_MARK_MOVE/);
});
