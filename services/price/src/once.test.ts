import assert from "node:assert/strict";
import { test } from "node:test";
import { OncePerKey } from "./once";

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
