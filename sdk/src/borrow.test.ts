import assert from "node:assert/strict";
import { test } from "node:test";
import { getPoolEncoder, getPositionEncoder, type Pool, type Position } from "./generated";
import { decodePoolData, decodePositionData } from "./accounts";
import { BORROW_INDEX_SCALE, borrowFee, borrowIndexAfter, borrowIndexAt, borrowRateBpsPerDay, holdingFee, timeFee, utilizationBps } from "./math";

const CURVE = { startTs: 1n, minBpsPerDay: 5, kinkUtilizationBps: 6_000, kinkBpsPerDay: 25, maxBpsPerDay: 400 };
const DAY = 86_400n;

test("utilization and the kinked rate match the program", () => {
  assert.equal(utilizationBps(0n, 0n), 0n);
  assert.equal(utilizationBps(1n, 0n), 10_000n);
  assert.equal(utilizationBps(250n, 1_000n), 2_500n);
  assert.equal(utilizationBps(2_000n, 1_000n), 10_000n);
  assert.deepEqual([0n, 3_000n, 6_000n, 8_000n, 10_000n, 20_000n].map((u) => borrowRateBpsPerDay(CURVE, u)), [5n, 15n, 25n, 212n, 400n, 400n]);
  assert.equal(borrowRateBpsPerDay({ ...CURVE, kinkUtilizationBps: 0 }, 5_000n), 202n);
});

test("golden values shared with the program", () => {
  const u = utilizationBps(5_378_123_456n, 10_003_600_000n);
  assert.equal(u, 5_376n);
  const r = borrowRateBpsPerDay(CURVE, u);
  assert.equal(r, 22n);
  const idx = borrowIndexAfter(0n, r, 2n * DAY + 1_234n);
  assert.equal(idx, 4_431_421_296n);
  assert.equal(borrowFee(5_378_123_456n, idx, 0n), 23_832_730n);
  assert.equal(holdingFee(3_585_000_000n, 5n, 0n, 3n * DAY), 5_377_500n);
  assert.equal(borrowRateBpsPerDay(CURVE, utilizationBps(6_706_000_000n, 10_007_000_000n)), 90n);
  const a = borrowIndexAfter(0n, 25n, DAY);
  assert.equal(a, (25n * BORROW_INDEX_SCALE) / 10_000n);
  assert.equal(borrowFee(1_000_000_000n, borrowIndexAfter(a, 400n, DAY / 2n), a), 20_000_000n);
});

test("the time fee is the old holding fee until the start, then borrow from each position's entry index", () => {
  const start = 1_000_000n;
  const pool = { reserved: 5_378_123_456n, lpAssets: 10_003_600_000n, borrowIndex: 0n, borrowIndexTs: start, borrow: { ...CURVE, startTs: start } };
  const position = { lastFeeTs: start - 3n * DAY, borrowIndex: 0n };
  const now = start + 2n * DAY + 1_234n;
  assert.equal(borrowIndexAt(pool, now), 4_431_421_296n);
  assert.equal(timeFee(5n, pool, position, 3_585_000_000n, 5_378_123_456n, now, now), 29_210_230n);
  assert.equal(borrowIndexAt(pool, start - 10n), 0n, "nothing accrues before the start");
  const off = { ...pool, borrow: { ...CURVE, startTs: 0n } };
  assert.equal(timeFee(5n, off, position, 3_585_000_000n, 5_378_123_456n, now, now), holdingFee(3_585_000_000n, 5n, position.lastFeeTs, now));
  const later = { lastFeeTs: start + DAY, borrowIndex: borrowIndexAt(pool, start + DAY) };
  assert.equal(
    timeFee(5n, pool, later, 3_585_000_000n, 5_378_123_456n, now, now),
    borrowFee(5_378_123_456n, borrowIndexAt(pool, now), later.borrowIndex),
    "a position opened after the start pays no holding fee",
  );
});

test("accounts written before the upgrade decode with zero borrow fields", () => {
  const position = decodePositionData(new Uint8Array(getPositionEncoder().encode({
    owner: "11111111111111111111111111111111", market: "11111111111111111111111111111111", rentPayer: "11111111111111111111111111111111",
    nonce: 7n, outcome: 1, bump: 255, shares: 10n, entryPrice: 400_000n, notional: 4n, margin: 2n, maxPayout: 6n, openFee: 0n,
    holdingFeePaid: 0n, marginAdded: 0n, leverageBps: 20_000, openedTs: 5n, lastFeeTs: 6n, borrowIndex: 99n, lastQuoteTs: 8n,
  } as Position)).slice(0, -24));
  assert.equal(position.borrowIndex, 0n);
  assert.equal(position.lastQuoteTs, 0n);
  assert.equal(position.lastFeeTs, 6n);
  assert.equal(position.nonce, 7n);
  const encodedPool = new Uint8Array(getPoolEncoder().encode({
    vault: "11111111111111111111111111111111", insuranceVault: "11111111111111111111111111111111", lpMint: "11111111111111111111111111111111",
    lpAssets: 100n, reserved: 40n, totalMargin: 3n, protocolFees: 0n, insurance: 0n, openPositions: 2n, totalVolume: 9n, bump: 1, vaultBump: 2,
    lpMintBump: 3, insuranceBump: 4, borrowIndex: 5n, borrowIndexTs: 6n, borrow: { ...CURVE, startTs: 7n },
  } as Pool));
  const pool = decodePoolData(encodedPool.slice(0, -40));
  assert.equal(pool.borrowIndex, 0n);
  assert.equal(pool.borrow.startTs, 0n);
  assert.equal(pool.insuranceBump, 4);
  assert.equal(decodePoolData(encodedPool).borrow.startTs, 7n);
});

test("a position written before partial-close quotes were single-use reads its last quote time as 0", () => {
  const full = new Uint8Array(getPositionEncoder().encode({
    owner: "11111111111111111111111111111111", market: "11111111111111111111111111111111", rentPayer: "11111111111111111111111111111111",
    nonce: 7n, outcome: 1, bump: 255, shares: 10n, entryPrice: 400_000n, notional: 4n, margin: 2n, maxPayout: 6n, openFee: 0n,
    holdingFeePaid: 0n, marginAdded: 0n, leverageBps: 20_000, openedTs: 5n, lastFeeTs: 6n, borrowIndex: 99n, lastQuoteTs: 8n,
  } as Position));
  const before = decodePositionData(full.slice(0, -8));
  assert.equal(before.borrowIndex, 99n);
  assert.equal(before.lastQuoteTs, 0n);
  assert.equal(decodePositionData(full).lastQuoteTs, 8n);
});
