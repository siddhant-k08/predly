import assert from "node:assert/strict";
import { test } from "node:test";
import { Cached, OncePerKey } from "./once";

test("a second submit of the same transaction while the first runs gets the first one's result, and the work runs once", async () => {
  const once = new OncePerKey<string>();
  let runs = 0;
  let land!: (signature: string) => void;
  const landed = new Promise<string>((r) => (land = r));
  const work = async () => {
    runs += 1;
    return landed;
  };
  const first = once.run("tx-1", work);
  const second = once.run("tx-1", work);
  assert.equal(second, first);
  land("signature-1");
  assert.deepEqual(await Promise.all([first, second]), ["signature-1", "signature-1"]);
  assert.equal(runs, 1);
});

test("a refusal is shared too, and once the work ends the same id can be submitted again", async () => {
  const once = new OncePerKey<string>();
  let runs = 0;
  const refuse = async (): Promise<string> => {
    runs += 1;
    throw new Error("Owner signature is invalid");
  };
  const [first, second] = [once.run("tx-2", refuse), once.run("tx-2", refuse)];
  await assert.rejects(first, /invalid/);
  await assert.rejects(second, /invalid/);
  assert.equal(runs, 1);
  assert.equal(await once.run("tx-2", async () => "signature-2"), "signature-2");
});

test("different transactions run independently", async () => {
  const once = new OncePerKey<string>();
  const [a, b] = [once.run("tx-a", async () => "a"), once.run("tx-b", async () => "b")];
  assert.notEqual(a, b);
  assert.deepEqual(await Promise.all([a, b]), ["a", "b"]);
});

test("a cached value is reused for its lifetime, one computation serves everyone asking meanwhile, and a failure is not kept", async () => {
  let clock = 1_000;
  const cached = new Cached<number>(3_000, () => clock);
  let runs = 0;
  const value = async () => ++runs;
  const [a, b] = [cached.get(value), cached.get(value)];
  assert.equal(b, a);
  assert.equal(await a, 1);
  clock += 2_999;
  assert.equal(await cached.get(value), 1, "within 3 s: the same valuation");
  clock += 1;
  assert.equal(await cached.get(value), 2, "after 3 s: a new one");
  clock += 3_000;
  const failed = cached.get(async () => {
    throw new Error("the pool changed during three reads in a row");
  });
  await assert.rejects(failed, /three reads/);
  assert.equal(await cached.get(value), 3, "a failure is dropped, so the next request computes again at once");
});
