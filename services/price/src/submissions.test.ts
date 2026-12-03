import assert from "node:assert/strict";
import { test } from "node:test";
import type { Signature } from "@solana/kit";
import type { SolanaRpc } from "@solpred/sdk";
import { EXPIRED_MESSAGE, SUBMISSION_TTL_MS, Submissions } from "./submissions";

const SIG = "5j7s6NiJS3JAkvgkoc18WVAsiSaci2pxB2A6ueCJP4tprA2TFg9wSyTLeYouxPBJEMzJinENTkpA52YStRW5Dia7" as Signature;
const LAST_VALID = 500n;

type Status = { err: unknown; confirmationStatus: string } | null;

function rpcAt(status: Status, height: bigint): SolanaRpc {
  return {
    getSignatureStatuses: () => ({ send: async () => ({ value: [status] }) }),
    getBlockHeight: () => ({ send: async () => height }),
  } as unknown as SolanaRpc;
}

test("a submission starts pending and settles once the network has an answer", async () => {
  const subs = new Submissions();
  subs.start("tx1", SIG, LAST_VALID, 1_000);
  assert.equal(subs.get("tx1")?.status, "pending");

  assert.equal((await subs.refresh("tx1", rpcAt(null, 10n)))?.status, "pending");
  assert.equal((await subs.refresh("tx1", rpcAt({ err: null, confirmationStatus: "processed" }, 10n)))?.status, "pending");
  const done = await subs.refresh("tx1", rpcAt({ err: null, confirmationStatus: "confirmed" }, 10n));
  assert.equal(done?.status, "confirmed");
  assert.equal(done?.signature, SIG);
});

test("a settled submission never changes again", async () => {
  const subs = new Submissions();
  subs.start("tx1", SIG, LAST_VALID);
  subs.settle("tx1", "confirmed");
  assert.equal((await subs.refresh("tx1", rpcAt(null, LAST_VALID + 1n)))?.status, "confirmed");
  assert.equal(subs.settle("tx1", "failed", "late")?.status, "confirmed");
});

test("no trace after the blockhash expired means it expired and nothing changed", async () => {
  const subs = new Submissions();
  subs.start("tx1", SIG, LAST_VALID);
  const s = await subs.refresh("tx1", rpcAt(null, LAST_VALID + 1n));
  assert.equal(s?.status, "expired");
  assert.equal(s?.error, EXPIRED_MESSAGE);
});

test("an error on chain settles as failed with the program's message", async () => {
  const subs = new Submissions();
  subs.start("tx1", SIG, LAST_VALID);
  const s = await subs.refresh("tx1", rpcAt({ err: { InstructionError: [1, { Custom: 6000 }] }, confirmationStatus: "confirmed" }, 10n));
  assert.equal(s?.status, "failed");
  assert.ok(s?.error && !s.error.includes("InstructionError"), `friendly message, got: ${s?.error}`);
});

test("old submissions are dropped, pending ones are kept longer", () => {
  const subs = new Submissions();
  subs.start("done", SIG, LAST_VALID, 0);
  subs.settle("done", "confirmed", null, 0);
  subs.start("open", SIG, LAST_VALID, 0);
  subs.prune(SUBMISSION_TTL_MS + 1);
  assert.equal(subs.get("done"), undefined);
  assert.equal(subs.get("open")?.status, "pending");
  subs.prune(2 * SUBMISSION_TTL_MS + 1);
  assert.equal(subs.get("open"), undefined);
});
