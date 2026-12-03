import {
  appendTransactionMessageInstructions,
  createDefaultRpcTransport,
  createSolanaRpc,
  createSolanaRpcFromTransport,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getSignatureFromTransaction,
  getTransactionDecoder,
  isSolanaError,
  partiallySignTransactionMessageWithSigners,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR,
  type Address,
  type Instruction,
  type RpcTransport,
  type Signature,
  type Transaction,
  type TransactionSigner,
} from "@solana/kit";
import { getVaultErrorMessage, type VaultError } from "./generated";

export type SolanaRpc = ReturnType<typeof createSolanaRpc>;

export function createRpc(url: string, retry: RetryOptions = {}): SolanaRpc {
  return createSolanaRpcFromTransport(withRetries(createDefaultRpcTransport({ url }), retry));
}

export type RetryOptions = {
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
};
const DEFAULT_RETRY: Required<RetryOptions> = { retries: 6, baseDelayMs: 500, maxDelayMs: 8_000 };
const RETRY_HTTP_STATUS = new Set([429, 502, 503, 504]);

export function retryDelayMs(e: unknown, attempt: number, opts: RetryOptions = {}): number | null {
  const o = { ...DEFAULT_RETRY, ...opts };
  if (attempt >= o.retries) return null;
  let retryAfterMs = 0;
  if (isSolanaError(e, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR)) {
    if (!RETRY_HTTP_STATUS.has(e.context.statusCode)) return null;
    const seconds = Number(e.context.headers?.get("retry-after"));
    if (Number.isFinite(seconds) && seconds > 0) retryAfterMs = seconds * 1_000;
  } else if (!(e instanceof TypeError)) {
    return null;
  }
  const backoff = Math.min(o.maxDelayMs, o.baseDelayMs * 2 ** attempt);
  return Math.min(o.maxDelayMs, Math.max(retryAfterMs, backoff * (0.5 + Math.random() / 2)));
}

export function withRetries<T extends RpcTransport>(transport: T, opts: RetryOptions = {}): T {
  const retrying = async (config: Parameters<RpcTransport>[0]) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await transport(config);
      } catch (e) {
        const delay = config.signal?.aborted ? null : retryDelayMs(e, attempt, opts);
        if (delay === null) throw e;
        await sleep(delay);
      }
    }
  };
  return retrying as T;
}

export type BuiltTransaction = {
  transaction: Transaction;
  lastValidBlockHeight: bigint;
};

export async function buildPartiallySigned(
  rpc: SolanaRpc,
  feePayer: TransactionSigner,
  instructions: readonly Instruction[],
): Promise<BuiltTransaction> {
  const { value: bh } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  const transaction = await partiallySignTransactionMessageWithSigners(message);
  return { transaction, lastValidBlockHeight: bh.lastValidBlockHeight };
}

export function encodeTransaction(tx: Transaction): string {
  return getBase64EncodedWireTransaction(tx);
}

export function decodeTransaction(base64: string): Transaction {
  return getTransactionDecoder().decode(getBase64Encoder().encode(base64));
}

export function missingSigners(tx: Transaction): Address[] {
  return Object.entries(tx.signatures)
    .filter(([, sig]) => sig == null)
    .map(([addr]) => addr as Address);
}

export async function messageDigest(tx: Transaction): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new Uint8Array(tx.messageBytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function addSignatures(
  tx: Transaction,
  signers: readonly { address: Address; signTransactions: (txs: readonly Transaction[]) => Promise<readonly Record<string, unknown>[]> }[],
): Promise<Transaction> {
  let signatures = { ...tx.signatures };
  for (const s of signers) {
    const [dict] = await s.signTransactions([tx as never]);
    signatures = { ...signatures, ...(dict as Record<string, never>) };
  }
  return Object.freeze({ ...tx, signatures });
}

export class TransactionFailedError extends Error {
  constructor(
    message: string,
    readonly signature?: string,
    readonly logs?: readonly string[],
    readonly programErrorCode?: number,
  ) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function sendAndConfirm(
  rpc: SolanaRpc,
  tx: Transaction,
  opts: { lastValidBlockHeight?: bigint; skipPreflight?: boolean; timeoutMs?: number } = {},
): Promise<Signature> {
  const wire = getBase64EncodedWireTransaction(tx);
  const signature = getSignatureFromTransaction(tx as never);
  const send = () =>
    rpc
      .sendTransaction(wire, {
        encoding: "base64",
        skipPreflight: opts.skipPreflight ?? false,
        preflightCommitment: "confirmed",
        maxRetries: 0n,
      })
      .send();
  try {
    await send();
  } catch (e) {
    throw toTransactionError(e, signature);
  }
  const deadline = Date.now() + (opts.timeoutMs ?? 90_000);
  let lastSend = Date.now();
  while (Date.now() < deadline) {
    await sleep(500);
    const { value } = await rpc.getSignatureStatuses([signature]).send();
    const st = value[0];
    if (st?.err) {
      throw new TransactionFailedError(
        `Transaction failed: ${JSON.stringify(st.err, bigintJson)}`,
        signature,
        undefined,
        customCodeFromTxError(st.err),
      );
    }
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) {
      return signature;
    }
    if (opts.lastValidBlockHeight !== undefined) {
      const height = await rpc.getBlockHeight({ commitment: "confirmed" }).send();
      if (height > opts.lastValidBlockHeight) {
        throw new TransactionFailedError("Transaction expired before confirmation", signature);
      }
    }
    if (Date.now() - lastSend > 2_000) {
      lastSend = Date.now();
      await send().catch(() => undefined);
    }
  }
  throw new TransactionFailedError("Timed out waiting for confirmation", signature);
}

function bigintJson(_k: string, v: unknown) {
  return typeof v === "bigint" ? v.toString() : v;
}

function customCodeFromTxError(err: unknown): number | undefined {
  const ie = (err as { InstructionError?: [number, { Custom?: number | bigint }] })?.InstructionError;
  const c = ie?.[1]?.Custom;
  return c === undefined ? undefined : Number(c);
}

export function vaultErrorMessage(code: number | undefined): string | undefined {
  if (code === undefined || code < 6000 || code > 6100) return undefined;
  try {
    return getVaultErrorMessage(code as VaultError);
  } catch {
    return undefined;
  }
}

export function toTransactionError(e: unknown, signature?: string): TransactionFailedError {
  let logs: readonly string[] | undefined;
  let code: number | undefined;
  let cur: unknown = e;
  for (let depth = 0; cur && depth < 6; depth++) {
    const ctx = (cur as { context?: Record<string, unknown> }).context;
    if (ctx) {
      if (!logs && Array.isArray(ctx.logs)) logs = ctx.logs as string[];
      if (code === undefined && (typeof ctx.code === "number" || typeof ctx.code === "bigint")) {
        const n = Number(ctx.code);
        if (n >= 6000) code = n;
      }
    }
    cur = (cur as { cause?: unknown }).cause;
  }
  if (code === undefined && logs) {
    const m = logs.join("\n").match(/Error Number: (\d+)/);
    if (m) code = Number(m[1]);
  }
  const friendly = vaultErrorMessage(code);
  const base = e instanceof Error ? e.message : String(e);
  return new TransactionFailedError(friendly ?? base, signature, logs, code);
}
