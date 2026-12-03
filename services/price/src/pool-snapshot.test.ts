import assert from "node:assert/strict";
import { test } from "node:test";
import { reconcilesWithPositions, samePoolState, type PoolTotals } from "./pool-snapshot";

const DEVNET_POOL: PoolTotals = {
  lpAssets: 201_183_813_986n,
  reserved: 3_975_518_515n,
  totalMargin: 438_720_000n,
  openPositions: 2n,
  lpSupply: 200_349_505_574n,
  vaultBalance: 201_637_424_887n,
};
const DEVNET_POSITIONS = [
  { margin: 398_800_000n, maxPayout: 148_314_607n },
  { margin: 39_920_000n, maxPayout: 3_827_203_908n },
];
const DEVNET_DEPOSIT = { amount: 50_000_000n, shares: 49_765_106n };

test("a devnet pool read twice with nothing in between matches, and its open positions reconcile", () => {
  assert.equal(samePoolState(DEVNET_POOL, { ...DEVNET_POOL }), true);
  assert.equal(reconcilesWithPositions(DEVNET_POOL, DEVNET_POSITIONS), true);
});

test("a settlement between the reads changes the pool, and positions read after it don't match the pool read before", () => {
  const [settled, kept] = DEVNET_POSITIONS;
  const after: PoolTotals = {
    ...DEVNET_POOL,
    reserved: DEVNET_POOL.reserved - settled!.maxPayout,
    totalMargin: DEVNET_POOL.totalMargin - settled!.margin,
    openPositions: 1n,
  };
  assert.equal(samePoolState(DEVNET_POOL, after), false);
  assert.equal(reconcilesWithPositions(DEVNET_POOL, [kept!]), false);
  assert.equal(reconcilesWithPositions(after, [kept!]), true);
});

test("an LP deposit between the reads changes the pool even though no position moved", () => {
  const after: PoolTotals = {
    ...DEVNET_POOL,
    lpAssets: DEVNET_POOL.lpAssets + DEVNET_DEPOSIT.amount,
    lpSupply: DEVNET_POOL.lpSupply + DEVNET_DEPOSIT.shares,
    vaultBalance: DEVNET_POOL.vaultBalance + DEVNET_DEPOSIT.amount,
  };
  assert.equal(samePoolState(DEVNET_POOL, after), false);
  assert.equal(reconcilesWithPositions(after, DEVNET_POSITIONS), true, "positions alone can't see it, so the pool is read on both sides");
});

test("a matching count is not enough: a position whose margin changed does not reconcile", () => {
  const [a, b] = DEVNET_POSITIONS;
  assert.equal(reconcilesWithPositions(DEVNET_POOL, [{ ...a!, margin: a!.margin + 1n }, b!]), false);
});
