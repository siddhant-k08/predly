import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createTransactionMessage,
  generateKeyPairSigner,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  SolanaError,
  SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE,
  SOLANA_ERROR__TRANSACTION_ERROR__BLOCKHASH_NOT_FOUND,
  type Blockhash,
  type Transaction,
} from "@solana/kit";
import {
  sendAndConfirm,
  signatureOutcome,
  toTransactionError,
  TransactionExpiredError,
  TransactionFailedError,
  TransactionUnconfirmedError,
  type SolanaRpc,
} from "./tx";

const LAST_VALID = 1_000n;
const fast = { lastValidBlockHeight: LAST_VALID, pollMs: 1, resendMs: 1, timeoutMs: 2_000 };

async function signedTx(): Promise<Transaction> {
  const payer = await generateKeyPairSigner();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: "Ht1ujDFL975UX9DEezJZCHxwwyiT1i4k7uW46pzwLiEr" as Blockhash, lastValidBlockHeight: LAST_VALID }, m),
  );
  return (await signTransactionMessageWithSigners(message)) as unknown as Transaction;
}

type Status = { err: unknown; confirmationStatus: "processed" | "confirmed" | "finalized" } | null;

function fakeRpc(o: {
  send?: (call: number) => unknown;
  status?: (call: number, history: boolean) => Status;
  height?: (call: number) => bigint;
}) {
  const calls = { send: 0, status: 0, height: 0 };
  const rpc = {
    sendTransaction: () => ({
      send: async () => {
        const r = o.send?.(++calls.send);
        if (r instanceof Error) throw r;
        return "sent";
      },
    }),
    getSignatureStatuses: (_s: unknown, cfg?: { searchTransactionHistory?: boolean }) => ({
      send: async () => ({ value: [o.status ? o.status(++calls.status, !!cfg?.searchTransactionHistory) : null] }),
    }),
    getBlockHeight: () => ({ send: async () => (o.height ? o.height(++calls.height) : 0n) }),
  };
  return { rpc: rpc as unknown as SolanaRpc, calls };
}

const confirmed: Status = { err: null, confirmationStatus: "confirmed" };

test("a confirmation is still found when status checks fail for a while", async () => {
  const tx = await signedTx();
  const { rpc } = fakeRpc({
    status: (call) => {
      if (call <= 2) throw new TypeError("fetch failed");
      return confirmed;
    },
  });
  assert.equal(await sendAndConfirm(rpc, tx, fast), getSignatureFromTransaction(tx));
});

test("a send that got no answer may still land, so it is followed instead of failed", async () => {
  const tx = await signedTx();
  let sent = 0;
  const { rpc, calls } = fakeRpc({
    send: (call) => {
      sent = call;
      return call === 1 ? new TypeError("fetch failed") : undefined;
    },
    status: () => (sent >= 2 ? confirmed : null),
  });
  assert.equal(await sendAndConfirm(rpc, tx, fast), getSignatureFromTransaction(tx));
  assert.ok(calls.send >= 2, "it was sent again");
});

test("a send the RPC rejects in preflight is a definite failure, nothing was forwarded", async () => {
  const tx = await signedTx();
  const preflight = new SolanaError(SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE, {
    __serverMessage: "Transaction simulation failed",
    logs: ["Program log: Error Number: 6001"],
  } as never);
  const { rpc, calls } = fakeRpc({ send: () => preflight });
  await assert.rejects(sendAndConfirm(rpc, tx, fast), (e) => {
    assert.ok(e instanceof TransactionFailedError);
    assert.ok(!(e instanceof TransactionUnconfirmedError) && !(e instanceof TransactionExpiredError));
    return true;
  });
  assert.equal(calls.status, 0);
});

test("an error on chain is a failure with the program's error code", async () => {
  const tx = await signedTx();
  const { rpc } = fakeRpc({ status: () => ({ err: { InstructionError: [0, { Custom: 6001 }] }, confirmationStatus: "confirmed" }) });
  await assert.rejects(sendAndConfirm(rpc, tx, fast), (e) => e instanceof TransactionFailedError && e.programErrorCode === 6001);
});

test("past its blockhash it is looked up in history once more before being called expired", async () => {
  const tx = await signedTx();
  const { rpc } = fakeRpc({ status: (_c, history) => (history ? confirmed : null), height: () => LAST_VALID + 1n });
  assert.equal(await sendAndConfirm(rpc, tx, fast), getSignatureFromTransaction(tx));
});

test("it is expired only when the network has no trace of it after the blockhash expired", async () => {
  const tx = await signedTx();
  const { rpc } = fakeRpc({ status: () => null, height: () => LAST_VALID + 1n });
  await assert.rejects(sendAndConfirm(rpc, tx, fast), (e) => e instanceof TransactionExpiredError && e.signature === getSignatureFromTransaction(tx));
});

test("processed but not confirmed when the blockhash expires is unknown, not expired", async () => {
  const tx = await signedTx();
  const { rpc } = fakeRpc({
    status: (_c, history) => (history ? { err: null, confirmationStatus: "processed" } : null),
    height: () => LAST_VALID + 1n,
  });
  await assert.rejects(sendAndConfirm(rpc, tx, fast), (e) => e instanceof TransactionUnconfirmedError);
});

test("running out of time with no answer is unknown, not failed, and keeps the signature", async () => {
  const tx = await signedTx();
  const { rpc } = fakeRpc({ status: () => null, height: () => 1n });
  await assert.rejects(sendAndConfirm(rpc, tx, { ...fast, timeoutMs: 30 }), (e) => {
    assert.ok(e instanceof TransactionUnconfirmedError);
    assert.equal(e.signature, getSignatureFromTransaction(tx));
    return true;
  });
});

test("converting an error keeps its kind and signature", () => {
  const e = new TransactionUnconfirmedError("Timed out waiting for confirmation", "sig");
  const out = toTransactionError(e);
  assert.ok(out instanceof TransactionUnconfirmedError);
  assert.equal(out.signature, "sig");
});

test("the outcome of a signature: confirmed, failed, still pending, or expired", async () => {
  const sig = getSignatureFromTransaction(await signedTx());
  const at = (status: Status, height: bigint) => signatureOutcome(fakeRpc({ status: () => status, height: () => height }).rpc, sig, LAST_VALID);
  assert.deepEqual(await at(confirmed, 1n), { status: "confirmed" });
  assert.equal((await at({ err: { InstructionError: [0, { Custom: 6001 }] }, confirmationStatus: "confirmed" }, 1n)).status, "failed");
  assert.deepEqual(await at({ err: null, confirmationStatus: "processed" }, LAST_VALID + 1n), { status: "pending" });
  assert.deepEqual(await at(null, 1n), { status: "pending" });
  assert.deepEqual(await at(null, LAST_VALID + 1n), { status: "expired" });
});

test("a simulation error retains the blockhash failure reported by the RPC", () => {
  const err = new SolanaError(SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE, {
    cause: new SolanaError(SOLANA_ERROR__TRANSACTION_ERROR__BLOCKHASH_NOT_FOUND),
  } as never);
  const failure = toTransactionError(err, "signature");
  assert.match(failure.message, /blockhash/i);
  assert.equal(failure.signature, "signature");
});
