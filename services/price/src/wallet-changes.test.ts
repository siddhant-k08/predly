import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Blockhash,
  type Instruction,
} from "@solana/kit";
import { checkWalletChanges, COMPUTE_BUDGET_PROGRAM, LIGHTHOUSE_PROGRAM, MAX_PRIORITY_FEE_LAMPORTS } from "./wallet-changes";

const SPONSOR = address("6dntzpZhbUvKdM7ddzdjCpiSVqTKdh5aQXSHNTKTbHCK");
const OWNER = address("HC6kxZbUq3zNQ6YkfF9bNY5o6m2wmDtWrMVuZ2YmdvXv");
const PROGRAM = address("K2VByFhCm6LFrGJaTYMiSvancyq4ZvwMERftKaFjYni");
const MINT = address("CpALifqX3q5z43LEx3ckFLZqJ8Lx9GXR4NHuRSko5f8U");
const OTHER = address("DfxdxyYd8DHH2pdxQzREpTR15q5ktEEqWrq7UzBGVdSi");
const SYSTEM = address("11111111111111111111111111111111");
const BUILT_BLOCKHASH = "Ht1ujDFL975UX9DEezJZCHxwwyiT1i4k7uW46pzwLiEr" as Blockhash;
const WALLET_BLOCKHASH = "EsHt4sYuNdUKJYRezgJJ5Twwh34xjUvAhoiNZ97HoART" as Blockhash;

const ours = (data = Uint8Array.of(7, 1, 2, 3)): Instruction => ({
  programAddress: PROGRAM,
  accounts: [
    { address: SPONSOR, role: AccountRole.WRITABLE_SIGNER },
    { address: OWNER, role: AccountRole.READONLY_SIGNER },
    { address: MINT, role: AccountRole.WRITABLE },
  ],
  data,
});

const le = (v: bigint, n: number) => Uint8Array.from({ length: n }, (_, i) => Number((v >> BigInt(8 * i)) & 0xffn));
const unitLimit = (units: bigint): Instruction => ({ programAddress: address(COMPUTE_BUDGET_PROGRAM), data: Uint8Array.of(2, ...le(units, 4)) });
const unitPrice = (micro: bigint): Instruction => ({ programAddress: address(COMPUTE_BUDGET_PROGRAM), data: Uint8Array.of(3, ...le(micro, 8)) });
const lighthouse: Instruction = {
  programAddress: address(LIGHTHOUSE_PROGRAM),
  accounts: [
    { address: SPONSOR, role: AccountRole.READONLY },
    { address: OTHER, role: AccountRole.READONLY },
  ],
  data: Uint8Array.of(9, 9, 9),
};

function message(instructions: Instruction[], blockhash: Blockhash = BUILT_BLOCKHASH, feePayer: Address = SPONSOR): Uint8Array {
  const m = pipe(
    createTransactionMessage({ version: 0 }),
    (x) => setTransactionMessageFeePayer(feePayer, x),
    (x) => setTransactionMessageLifetimeUsingBlockhash({ blockhash, lastValidBlockHeight: 100n }, x),
    (x) => appendTransactionMessageInstructions(instructions, x),
  );
  return new Uint8Array(compileTransaction(m).messageBytes);
}

test("an unchanged transaction is accepted with nothing added", () => {
  const built = message([ours()]);
  assert.deepEqual(checkWalletChanges(built, built), {
    ok: true,
    added: [],
    blockhash: BUILT_BLOCKHASH,
    blockhashChanged: false,
    priorityFeeLamports: 0n,
  });
});

test("Phantom-style changes are accepted: compute budget, a Lighthouse assertion and a fresh blockhash", () => {
  const built = message([ours()]);
  const signed = message([unitLimit(200_000n), unitPrice(50_000n), ours(), lighthouse], WALLET_BLOCKHASH);
  const r = checkWalletChanges(built, signed);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.deepEqual(r.added, ["compute-budget:2", "compute-budget:3", "lighthouse-assertion"]);
  assert.equal(r.blockhashChanged, true);
  assert.equal(r.blockhash, WALLET_BLOCKHASH);
  assert.equal(r.priorityFeeLamports, 10_000n);
});

test("a priority fee without a unit limit is charged at the default units per instruction", () => {
  const r = checkWalletChanges(message([ours()]), message([unitPrice(100_000n), ours()]));
  assert.equal(r.ok && r.priorityFeeLamports, 20_000n);
});

test("any other added instruction is refused, and says which program", () => {
  const transfer: Instruction = {
    programAddress: SYSTEM,
    accounts: [
      { address: SPONSOR, role: AccountRole.WRITABLE_SIGNER },
      { address: OTHER, role: AccountRole.WRITABLE },
    ],
    data: Uint8Array.of(2, 0, 0, 0, 0, 202, 154, 59, 0, 0, 0, 0),
  };
  assert.deepEqual(checkWalletChanges(message([ours()]), message([ours(), transfer])), {
    ok: false,
    reason: `an instruction for program ${SYSTEM} was added`,
  });
});

test("our own instructions must stay unchanged, present and in order", () => {
  const built = message([ours(), ours(Uint8Array.of(8))]);
  const changed = checkWalletChanges(built, message([ours(Uint8Array.of(7, 1, 2, 4)), ours(Uint8Array.of(8))]));
  assert.equal(changed.ok, false);
  assert.match(changed.ok ? "" : changed.reason, /changed or removed/);
  assert.equal(checkWalletChanges(built, message([ours()])).ok, false);
  assert.equal(checkWalletChanges(built, message([ours(Uint8Array.of(8)), ours()])).ok, false);
});

test("the fee payer and the signers cannot change", () => {
  const built = message([ours()]);
  assert.deepEqual(checkWalletChanges(built, message([ours()], BUILT_BLOCKHASH, OWNER)), { ok: false, reason: "the fee payer changed" });
  const newSigner: Instruction = { ...lighthouse, accounts: [{ address: OTHER, role: AccountRole.READONLY_SIGNER }] };
  assert.deepEqual(checkWalletChanges(built, message([ours(), newSigner])), { ok: false, reason: "the set of signers changed" });
});

test("a priority fee above the cap is refused, since the sponsor pays it", () => {
  const r = checkWalletChanges(message([ours()]), message([unitLimit(1_400_000n), unitPrice(1_000_000n), ours()]));
  assert.equal(r.ok, false);
  assert.match(r.ok ? "" : r.reason, new RegExp(`allow up to ${MAX_PRIORITY_FEE_LAMPORTS}`));
});

test("garbage is refused, not thrown", () => {
  assert.deepEqual(checkWalletChanges(message([ours()]), Uint8Array.of(1, 2, 3)), { ok: false, reason: "the signed transaction could not be decoded" });
});

const memoryWrite = (payer: Address): Instruction => ({
  programAddress: address(LIGHTHOUSE_PROGRAM),
  accounts: [
    { address: address(LIGHTHOUSE_PROGRAM), role: AccountRole.READONLY },
    { address: SYSTEM, role: AccountRole.READONLY },
    { address: payer, role: AccountRole.WRITABLE_SIGNER },
    { address: OTHER, role: AccountRole.WRITABLE },
    { address: MINT, role: AccountRole.READONLY },
  ],
  data: Uint8Array.of(0, 0, 254, 0, 0),
});

const memoryClose = (payer: Address): Instruction => ({
  programAddress: address(LIGHTHOUSE_PROGRAM),
  accounts: [
    { address: address(LIGHTHOUSE_PROGRAM), role: AccountRole.READONLY },
    { address: payer, role: AccountRole.WRITABLE_SIGNER },
    { address: OTHER, role: AccountRole.WRITABLE },
  ],
  data: Uint8Array.of(1, 0, 254),
});

test("a Lighthouse memory instruction that names the sponsor as its payer is refused", () => {
  const built = message([ours()]);
  for (const ix of [memoryWrite(SPONSOR), memoryClose(SPONSOR)]) {
    assert.deepEqual(checkWalletChanges(built, message([ours(), ix])), {
      ok: false,
      reason: "a Lighthouse memory instruction that the sponsor would pay for was added",
    });
  }
});

test("a Lighthouse memory instruction the wallet pays for itself is accepted", () => {
  const owned = (data = Uint8Array.of(7, 1, 2, 3)): Instruction => ({
    ...ours(data),
    accounts: [
      { address: SPONSOR, role: AccountRole.WRITABLE_SIGNER },
      { address: OWNER, role: AccountRole.WRITABLE_SIGNER },
      { address: MINT, role: AccountRole.WRITABLE },
    ],
  });
  const r = checkWalletChanges(message([owned()]), message([memoryWrite(OWNER), owned(), memoryClose(OWNER)]));
  assert.equal(r.ok, true);
  assert.deepEqual(r.ok && r.added, ["lighthouse-memory", "lighthouse-memory"]);
});

test("an unknown or empty Lighthouse instruction is refused", () => {
  const built = message([ours()]);
  for (const data of [Uint8Array.of(18), Uint8Array.of(255, 1), new Uint8Array()]) {
    assert.deepEqual(checkWalletChanges(built, message([ours(), { ...lighthouse, data }])), {
      ok: false,
      reason: "an unknown Lighthouse instruction was added",
    });
  }
});

test("every Lighthouse assertion is accepted, whichever accounts it reads", () => {
  const built = message([ours()]);
  for (let kind = 2; kind < 18; kind++) {
    const r = checkWalletChanges(built, message([ours(), { ...lighthouse, data: Uint8Array.of(kind, 0) }]));
    assert.deepEqual(r.ok && r.added, ["lighthouse-assertion"], `assertion ${kind}`);
  }
});
