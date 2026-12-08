import assert from "node:assert/strict";
import { test } from "node:test";
import { SlidingWindow, waitText } from "./rate";

test("a window allows its limit, then says how long to wait", () => {
  const w = new SlidingWindow(2, 60_000);
  assert.equal(w.take("a", 0), 0);
  assert.equal(w.take("a", 10_000), 0);
  assert.equal(w.take("a", 20_000), 40);
  assert.equal(w.take("b", 20_000), 0, "keys are separate");
  assert.equal(w.take("a", 60_001), 0, "the oldest hit has left the window");
  w.prune(200_000);
  assert.equal(w.size(), 0);
});

test("a wait reads in seconds, then minutes, then hours", () => {
  assert.equal(waitText(59), "59s");
  assert.equal(waitText(89), "89s");
  assert.equal(waitText(90), "2 min");
  assert.equal(waitText(5_399), "90 min");
  assert.equal(waitText(5_400), "2 h");
});
