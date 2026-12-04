import assert from "node:assert/strict";
import { test } from "node:test";
import { address } from "@solana/kit";
import { portfolioReader } from "./portfolio";

const owner = address("FBLc4ManKT2XupAoW2fNE9YLDqiPv1FHWzkZhXtSFCcp");
const other = address("11111111111111111111111111111111");

test("wallets share a slow scan and its cache lifetime starts on completion", async () => {
  let now = 0, reads = 0;
  let finish!: (value: []) => void;
  const read = portfolioReader(() => {
    reads++;
    return new Promise<[]>(resolve => { finish = resolve; });
  }, () => now);
  const first = read(owner);
  now += 5_000;
  const second = read(other);
  assert.equal(reads, 1);
  finish([]);
  assert.deepEqual(await Promise.all([first, second]), [[], []]);
  await read(owner);
  assert.equal(reads, 1);
  now += 4_000;
  const next = read(owner);
  assert.equal(reads, 2);
  finish([]);
  await next;
});

test("a throttled scan never returns an empty balance or causes a retry per wallet", async () => {
  let now = 0, reads = 0;
  const read = portfolioReader(async () => {
    if (++reads === 1) throw new Error("429");
    return [];
  }, () => now);
  await assert.rejects(read(owner), /429/);
  await assert.rejects(read(other), /429/);
  assert.equal(reads, 1);
  now += 4_000;
  assert.deepEqual(await read(owner), []);
  assert.equal(reads, 2);
});
