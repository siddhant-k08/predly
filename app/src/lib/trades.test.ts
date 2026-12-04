import assert from "node:assert/strict";
import { test } from "node:test";
import idl from "@solpred/sdk/idl/vault.json";
import { event, field } from "../app/docs/examples";
import reduced from "./fixtures-position-reduced.json";
import { tradeLabel, tradePrice, tradeSize } from "./trades";

test("a real partial close reads as one, at its exit price, with the shares it closed", () => {
  assert.equal(reduced.signature, "34mMCnH53YJxVeZ7mBQAho3ZuXzXaXFd7aBNjeuToDaXhdirrzd5XoAzBMYFFWqBLYqAUqTxjiBxwwpLH2z78BnV");
  assert.equal(tradeLabel(reduced), "Partly closed");
  assert.equal(tradePrice(reduced), "581885");
  assert.notEqual(tradePrice(reduced), reduced.data.entryPrice);
  assert.deepEqual(tradeSize(reduced), { shares: 171926470n });
});

test("real devnet opens, closes, liquidations, cuts and settlements show the price and size of what happened", () => {
  const open = event("journey", "PositionOpened");
  assert.deepEqual([tradeLabel(open), tradePrice(open), tradeSize(open)], ["Opened", field(open, "entryPrice"), { usdc: field(open, "notional") }]);

  const partial = event("journey", "PositionLiquidated", 0);
  assert.deepEqual([tradeLabel(partial), tradePrice(partial), tradeSize(partial)], ["Partly liquidated", field(partial, "markPrice"), { shares: 270975739n }]);
  assert.notDeepEqual(tradeSize(partial), { shares: BigInt(field(partial, "shares")) }, "a partial liquidation's size is what it closed, not the whole position");

  const full = event("full", "PositionLiquidated");
  assert.deepEqual([tradeLabel(full), tradePrice(full), tradeSize(full)], ["Liquidated", field(full, "markPrice"), { shares: BigInt(field(full, "shares")) }]);

  const cut = event("journey", "PositionDeleveraged");
  const cutShares = BigInt(field(cut, "sharesBefore")) - BigInt(field(cut, "sharesAfter"));
  assert.ok(cutShares > 0n);
  assert.deepEqual([tradeLabel(cut), tradePrice(cut), tradeSize(cut)], ["Cut to 1x", field(cut, "markPrice"), { shares: cutShares }]);

  const closed = event("flat", "PositionClosed");
  assert.deepEqual([tradeLabel(closed), tradePrice(closed), tradeSize(closed)], ["Closed", field(closed, "exitPrice"), { shares: BigInt(field(closed, "shares")) }]);

  assert.equal(tradePrice(event("win", "PositionSettled")), "1000000");
  assert.equal(tradePrice(event("journey", "PositionSettled")), "0");
  assert.equal(tradePrice(event("void", "PositionSettled")), null);
  const added = event("profit", "MarginAdded");
  assert.deepEqual([tradeLabel(added), tradePrice(added), tradeSize(added)], ["Margin added", null, null]);
});

test("every program event about a position has a label, processing at the closing snapshot included", () => {
  const types = new Map(idl.types.map((t) => [t.name, t.type as { fields?: { name: string }[] }]));
  const about = idl.events.map((e) => e.name).filter((n) => {
    const names = (types.get(n)?.fields ?? []).map((f) => f.name);
    return names.includes("position") && names.includes("owner");
  });
  assert.ok(about.includes("ClosingProcessed"));
  for (const name of about) assert.notEqual(tradeLabel({ name, data: {} }), name, name);
  assert.equal(tradeLabel({ name: "ClosingProcessed", data: { cut: true } }), "Cut to 1x at closing");
  assert.equal(tradeLabel({ name: "ClosingProcessed", data: { cut: false } }), "Closed out at closing");
});
