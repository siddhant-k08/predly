import { getCompiledTransactionMessageDecoder } from "@solana/kit";

export const COMPUTE_BUDGET_PROGRAM = "ComputeBudget111111111111111111111111111111";
export const LIGHTHOUSE_PROGRAM = "L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95";
const LIGHTHOUSE_INSTRUCTIONS = 18;
const LIGHTHOUSE_PAYER_AT: Record<number, number> = { 0: 2, 1: 1 };
export const MAX_PRIORITY_FEE_LAMPORTS = 100_000n;
const DEFAULT_UNITS_PER_INSTRUCTION = 200_000n;
const MAX_UNITS = 1_400_000n;

type Account = { address: string; signer: boolean; writable: boolean };
type Ix = { program: string; accounts: Account[]; data: Uint8Array };

export type WalletChanges =
  | { ok: true; added: string[]; blockhash: string; blockhashChanged: boolean; priorityFeeLamports: bigint }
  | { ok: false; reason: string };

function decode(bytes: Uint8Array) {
  const m = getCompiledTransactionMessageDecoder().decode(bytes);
  if (!("instructions" in m)) throw new Error("unsupported transaction version");
  const { numSignerAccounts: s, numReadonlySignerAccounts: rs, numReadonlyNonSignerAccounts: rn } = m.header;
  const keys = m.staticAccounts as readonly string[];
  const role = (i: number) => ({ signer: i < s, writable: i < s ? i < s - rs : i < keys.length - rn });
  const instructions: Ix[] = m.instructions.map((ix) => ({
    program: keys[ix.programAddressIndex] ?? "",
    accounts: (ix.accountIndices ?? []).map((i) => ({ address: keys[i] ?? "", ...role(i) })),
    data: new Uint8Array(ix.data ?? new Uint8Array()),
  }));
  const lookups = "addressTableLookups" in m ? (m.addressTableLookups ?? []) : [];
  const signers = keys.slice(0, s).map((k, i) => `${k}:${role(i).writable ? "w" : "r"}`);
  return { version: m.version, keys, signers, lifetime: m.lifetimeToken, lookups, instructions };
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function sameIx(a: Ix, b: Ix): boolean {
  return (
    a.program === b.program &&
    sameBytes(a.data, b.data) &&
    a.accounts.length === b.accounts.length &&
    a.accounts.every((x, i) => {
      const y = b.accounts[i];
      return y !== undefined && x.address === y.address && x.signer === y.signer && x.writable === y.writable;
    })
  );
}

function readLe(bytes: Uint8Array): bigint {
  return bytes.reduceRight((acc, b) => (acc << 8n) + BigInt(b), 0n);
}

function fail(reason: string): WalletChanges {
  return { ok: false, reason };
}

export function checkWalletChanges(built: Uint8Array, signed: Uint8Array): WalletChanges {
  let a: ReturnType<typeof decode>;
  let b: ReturnType<typeof decode>;
  try {
    a = decode(built);
    b = decode(signed);
  } catch {
    return fail("the signed transaction could not be decoded");
  }
  if (a.version !== b.version) return fail("the transaction version changed");
  if (b.lookups.length > a.lookups.length) return fail("address lookup tables were added");
  if (a.keys[0] !== b.keys[0]) return fail("the fee payer changed");
  const signersBefore = [...a.signers].sort().join(",");
  const signersAfter = [...b.signers].sort().join(",");
  if (signersBefore !== signersAfter) return fail("the set of signers changed");

  const extra: Ix[] = [];
  let next = 0;
  for (const ix of b.instructions) {
    const want = a.instructions[next];
    if (want && sameIx(ix, want)) {
      next += 1;
      continue;
    }
    extra.push(ix);
  }
  if (next < a.instructions.length) {
    return fail(`an instruction we built was changed or removed (program ${a.instructions[next]?.program})`);
  }

  let unitLimit: bigint | null = null;
  let unitPrice = 0n;
  const added: string[] = [];
  for (const ix of extra) {
    if (ix.program === COMPUTE_BUDGET_PROGRAM) {
      if (ix.accounts.length > 0) return fail("a compute-budget instruction with accounts was added");
      const [kind, ...rest] = ix.data;
      const body = Uint8Array.from(rest);
      if (kind === 2 && body.length === 4) unitLimit = readLe(body);
      else if (kind === 3 && body.length === 8) unitPrice = readLe(body);
      else if (!((kind === 1 || kind === 4) && body.length === 4)) return fail("an unknown compute-budget instruction was added");
      added.push(`compute-budget:${kind}`);
      continue;
    }
    if (ix.program === LIGHTHOUSE_PROGRAM) {
      const kind = ix.data[0];
      if (kind === undefined || kind >= LIGHTHOUSE_INSTRUCTIONS) return fail("an unknown Lighthouse instruction was added");
      const payerAt = LIGHTHOUSE_PAYER_AT[kind];
      if (payerAt === undefined) {
        added.push("lighthouse-assertion");
        continue;
      }
      const payer = ix.accounts[payerAt];
      if (!payer) return fail("a Lighthouse memory instruction without its payer was added");
      if (payer.address === b.keys[0]) return fail("a Lighthouse memory instruction that the sponsor would pay for was added");
      added.push("lighthouse-memory");
      continue;
    }
    return fail(`an instruction for program ${ix.program} was added`);
  }

  const counted = BigInt(b.instructions.filter((ix) => ix.program !== COMPUTE_BUDGET_PROGRAM).length);
  const units = unitLimit ?? (DEFAULT_UNITS_PER_INSTRUCTION * counted < MAX_UNITS ? DEFAULT_UNITS_PER_INSTRUCTION * counted : MAX_UNITS);
  const priorityFeeLamports = (unitPrice * units + 999_999n) / 1_000_000n;
  if (priorityFeeLamports > MAX_PRIORITY_FEE_LAMPORTS) {
    return fail(`the wallet set a priority fee of ${priorityFeeLamports} lamports; we pay the fees and allow up to ${MAX_PRIORITY_FEE_LAMPORTS}`);
  }
  return { ok: true, added, blockhash: b.lifetime, blockhashChanged: a.lifetime !== b.lifetime, priorityFeeLamports };
}
