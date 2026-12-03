import assert from "node:assert/strict";
import { test } from "node:test";
import { stalePriceProblem, type LiveView } from "./stale";

const NOW = 1_800_000_000;
const view = (sourceId: string, priceTs: number | null, status = 0, reduceOnlyTs = BigInt(NOW + 3_600)): LiveView => ({
  onchain: { sourceId, status, reduceOnlyTs },
  marks: priceTs === null ? undefined : { priceTs },
});

test("fresh live markets raise nothing", () => {
  assert.equal(stalePriceProblem([view("A", NOW - 10), view("B", NOW - 299)], NOW, 300), null);
});

test("a live market with no fresh price for too long is named", () => {
  assert.match(stalePriceProblem([view("A", NOW - 10), view("B", NOW - 301), view("C", null)], NOW, 300) ?? "", /^2 live markets without a fresh price for over 300s \(B, C\)/);
});

test("markets in reduce-only or already closed are left out", () => {
  assert.equal(stalePriceProblem([view("A", NOW - 900, 0, BigInt(NOW - 1)), view("B", NOW - 900, 2)], NOW, 300), null);
});
