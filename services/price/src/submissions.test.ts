import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import type { Signature } from "@solana/kit";
import type { SolanaRpc } from "@solpred/sdk";
import { healthReport, resetBeats } from "@solpred/common";
import { EXPIRED_MESSAGE, JOURNAL_WORK, JournalError, SUBMISSION_TTL_MS, Submissions } from "./submissions";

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

const dir = mkdtempSync(path.join(tmpdir(), "solpred-submissions-"));
after(() => rmSync(dir, { recursive: true, force: true }));
let n = 0;
const fileFor = () => path.join(dir, `s${n++}.jsonl`);
const meta = { kind: "faucet", owner: "Owner1111111111111111111111111111111111111" };

test("a pending submission survives a restart and is settled afterwards", async () => {
  const file = fileFor();
  new Submissions(file, 1_000).start("tx1", SIG, LAST_VALID, 1_000, meta);
  const reopened = new Submissions(file, 2_000);
  assert.equal(reopened.get("tx1")?.status, "pending");
  assert.equal(reopened.get("tx1")?.lastValidBlockHeight, LAST_VALID);
  assert.deepEqual(reopened.get("tx1")?.meta, meta);
  assert.deepEqual(reopened.pending().map((x) => x.txId), ["tx1"]);
  const r = await reopened.resolve("tx1", rpcAt({ err: null, confirmationStatus: "confirmed" }, 10n), 3_000);
  assert.equal(r.settledNow, true);
  assert.equal(new Submissions(file, 4_000).get("tx1")?.status, "confirmed");
});

test("only the call that settles a submission reports it, so its price is recorded once", async () => {
  const subs = new Submissions(fileFor());
  subs.start("tx1", SIG, LAST_VALID);
  const rpc = rpcAt({ err: null, confirmationStatus: "confirmed" }, 10n);
  assert.equal((await subs.resolve("tx1", rpc)).settledNow, true);
  assert.equal((await subs.resolve("tx1", rpc)).settledNow, false);
});

test("restarting compacts the file to one line per submission and drops old ones", () => {
  const file = fileFor();
  const subs = new Submissions(file, 0);
  subs.start("old", SIG, LAST_VALID, 0, meta);
  subs.settle("old", "confirmed", null, 0);
  subs.start("new", SIG, LAST_VALID, SUBMISSION_TTL_MS, meta);
  subs.settle("new", "failed", "boom", SUBMISSION_TTL_MS);
  assert.equal(readFileSync(file, "utf8").trim().split("\n").length, 4);
  const reopened = new Submissions(file, SUBMISSION_TTL_MS + 1);
  assert.equal(reopened.get("old"), undefined);
  assert.equal(reopened.get("new")?.error, "boom");
  assert.equal(readFileSync(file, "utf8").trim().split("\n").length, 1);
});

test("two checks racing on the same submission settle it once", async () => {
  const subs = new Submissions(fileFor());
  subs.start("tx1", SIG, LAST_VALID);
  const rpc = rpcAt({ err: null, confirmationStatus: "confirmed" }, 10n);
  const results = await Promise.all([subs.resolve("tx1", rpc), subs.resolve("tx1", rpc)]);
  assert.deepEqual(results.map((r) => r.settledNow).sort(), [false, true]);
});

const asRoot = process.getuid?.() === 0;
const journalProblems = () => healthReport(60_000).work.problems.filter((p) => p.startsWith(JOURNAL_WORK));

test("a journal that can't be written stops a submission before anything is sent", () => {
  const subs = new Submissions(path.join(dir, "no-such-folder", "submissions.jsonl"));
  assert.throws(() => subs.start("tx1", SIG, LAST_VALID, 1_000), JournalError);
  assert.equal(subs.get("tx1"), undefined, "no record claims a send that never happened");
});

test("a write failure after the send keeps the outcome in memory, reports the journal, and clears when storage returns", { skip: asRoot }, () => {
  resetBeats();
  const file = fileFor();
  const subs = new Submissions(file);
  for (const id of ["tx1", "tx2", "tx3"]) subs.start(id, SIG, LAST_VALID, 1_000);
  chmodSync(file, 0o400);
  try {
    for (const id of ["tx1", "tx2", "tx3"]) assert.equal(subs.settle(id, "confirmed", null, 2_000)?.status, "confirmed");
    assert.equal(subs.get("tx1")?.status, "confirmed");
    assert.equal(journalProblems().length, 1, "three failed writes in a row raise a health problem");
  } finally {
    chmodSync(file, 0o600);
  }
  subs.start("tx4", SIG, LAST_VALID, 3_000);
  assert.equal(journalProblems().length, 0, "the next good write clears it");
  const reopened = new Submissions(file, 3_000);
  assert.equal(reopened.get("tx1")?.status, "pending", "a restart sees the durable record with its signature and resolves it from the chain");
  assert.equal(reopened.get("tx1")?.signature, SIG);
});

test("a cut-off last line is skipped when the journal loads", () => {
  const file = fileFor();
  const subs = new Submissions(file);
  subs.start("tx1", SIG, LAST_VALID, 1_000);
  subs.start("tx2", SIG, LAST_VALID, 1_000);
  const text = readFileSync(file, "utf8");
  writeFileSync(file, text + text.slice(0, 40));
  const reopened = new Submissions(file, 1_000);
  assert.deepEqual([reopened.get("tx1")?.status, reopened.get("tx2")?.status], ["pending", "pending"]);
  assert.equal(readFileSync(file, "utf8").trim().split("\n").length, 2, "the load rewrites a clean journal");
});

test("a failed compaction leaves the journal as it was", { skip: asRoot }, () => {
  const folder = path.join(dir, `compact-${Date.now()}`);
  mkdirSync(folder);
  const file = path.join(folder, "submissions.jsonl");
  const subs = new Submissions(file);
  subs.start("tx1", SIG, LAST_VALID, 1_000);
  const before = readFileSync(file, "utf8");
  chmodSync(folder, 0o500);
  try {
    subs.prune(1_000 + 3 * SUBMISSION_TTL_MS);
  } finally {
    chmodSync(folder, 0o700);
  }
  assert.equal(readFileSync(file, "utf8"), before);
});
