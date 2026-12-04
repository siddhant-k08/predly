import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeConfigData } from "./accounts";
import { getConfigDecoder, getConfigEncoder, getConfigSize } from "./generated";

const DEPLOYED_CONFIG_SIZE = 276;

function encodedConfig(sideCapBps: number, minHoldSecs: number): Uint8Array {
  const blank = new Uint8Array(getConfigSize());
  const base = getConfigDecoder().decode(blank);
  return new Uint8Array(getConfigEncoder().encode({ ...base, maxLeverageBps: 40_000, marketCapBps: 500, sideCapBps, minHoldSecs, minOpenPrice: 20_000, maxOpenPrice: 980_000 }));
}

test("a config written by the current program reads its side cap and minimum hold", () => {
  const c = decodeConfigData(encodedConfig(300, 60));
  assert.deepEqual([c.maxLeverageBps, c.marketCapBps, c.sideCapBps, c.minHoldSecs], [40_000, 500, 300, 60]);
});

test("a config written before the side cap, minimum hold and open range existed reads them as off", () => {
  const full = encodedConfig(300, 60);
  const old = full.slice(0, DEPLOYED_CONFIG_SIZE - 14);
  const c = decodeConfigData(old);
  assert.deepEqual([c.maxLeverageBps, c.marketCapBps, c.sideCapBps, c.minHoldSecs, c.minOpenPrice, c.maxOpenPrice], [40_000, 500, 0, 0, 0, 0]);
});

test("a config written before risk tiers existed reads every tier as unset and keeps its other settings", () => {
  const full = encodedConfig(300, 60);
  assert.ok(full.length > DEPLOYED_CONFIG_SIZE);
  const c = decodeConfigData(full.slice(0, DEPLOYED_CONFIG_SIZE));
  assert.deepEqual([c.sideCapBps, c.minHoldSecs, c.maxOpenPrice], [300, 60, 980_000]);
  assert.deepEqual(c.tiers.map((t) => t.maxLeverageBps), [0, 0, 0]);
});

test("an LP instruction converts to the layout the program before P1-11 expects", async () => {
  const { lpDepositIx, lpWithdrawIx, legacyLpInstruction } = await import("./instructions");
  const signer = (a: string) => ({ address: a as never, signTransactions: async () => [] }) as never;
  const protocol = {
    programAddress: "K2VByFhCm6LFrGJaTYMiSvancyq4ZvwMERftKaFjYni", config: "11111111111111111111111111111112", pool: "11111111111111111111111111111113",
    vault: "11111111111111111111111111111114", lpMint: "11111111111111111111111111111115", usdcMint: "11111111111111111111111111111116",
  } as never;
  const owner = signer("11111111111111111111111111111117");
  const deposit = await lpDepositIx(protocol, { payer: owner, owner, amount: 5_000_000n, minShares: 7n, quote: { sharePrice: 9n, priceTs: 1n, expiry: 2n } });
  const old = legacyLpInstruction(deposit);
  assert.equal(old.data?.length, 16);
  assert.deepEqual([...old.data!.slice(0, 8)], [27, 77, 210, 69, 12, 43, 148, 16]);
  assert.equal(new DataView(old.data!.buffer, old.data!.byteOffset + 8, 8).getBigUint64(0, true), 5_000_000n);
  assert.equal(old.accounts?.length, (deposit.accounts?.length ?? 0) - 1);
  const withdraw = legacyLpInstruction(await lpWithdrawIx(protocol, { owner, shares: 3n }));
  assert.deepEqual([...withdraw.data!.slice(0, 8)], [205, 206, 130, 170, 173, 51, 11, 169]);
  assert.equal(withdraw.accounts?.length, 9);
  assert.throws(() => legacyLpInstruction(old));
});
