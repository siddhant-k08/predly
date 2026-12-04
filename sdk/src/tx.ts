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
  SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE,
  SOLANA_ERROR__TRANSACTION_ERROR__BLOCKHASH_NOT_FOUND,
  SolanaError,
  type Address,
  type Instruction,
  type RpcTransport,
  type Signature,
  type Transaction,
  type TransactionSigner,
} from "@solana/kit";
import { getVaultErrorMessage, type VaultError } from "./generated";

export type SolanaRpc = ReturnType<typeof createSolanaRpc>;

export function createRpc(url: string, retry: RetryOptions = {}, limits: RpcLimits = {}): SolanaRpc {
  return createSolanaRpcFromTransport(withRetries(createDefaultRpcTransport({ url }), retry, rpcGate(url, limits)));
}

export type RpcLimits = {
  maxPerSecond?: number;
  maxCooldownMs?: number;
  maxWaitMs?: number;
};
const DEFAULT_LIMITS: Required<RpcLimits> = { maxPerSecond: 4, maxCooldownMs: 60_000, maxWaitMs: 20_000 };
const STRIKES_FORGOTTEN_MS = 60_000;

export function rateLimited(e: unknown): boolean {
  return isSolanaError(e, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR) && e.context.statusCode === 429;
}

function retryAfterMs(e: unknown): number | undefined {
  if (!isSolanaError(e, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR)) return undefined;
  const seconds = Number(e.context.headers?.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1_000 : undefined;
}

export class RpcGate {
  private nextAt = 0;
  private pausedUntil = 0;
  private strikes = 0;
  private lastLimitedAt = Number.NEGATIVE_INFINITY;
  readonly limits: Required<RpcLimits>;

  constructor(limits: RpcLimits = {}, private readonly now: () => number = Date.now) {
    this.limits = { ...DEFAULT_LIMITS, ...limits };
  }

  pausedForMs(): number {
    return Math.max(0, this.pausedUntil - this.now());
  }

  async take(signal?: AbortSignal): Promise<void> {
    for (;;) {
      const now = this.now();
      const paused = this.pausedUntil - now;
      if (paused > this.limits.maxWaitMs) {
        throw new SolanaError(SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, {
          headers: new Headers({ "retry-after": String(Math.ceil(paused / 1_000)) }),
          message: "Too Many Requests: waiting out the RPC's rate limit before sending more",
          statusCode: 429,
        });
      }
      const at = Math.max(this.pausedUntil, this.nextAt);
      if (at <= now) {
        this.nextAt = now + (this.limits.maxPerSecond > 0 ? 1_000 / this.limits.maxPerSecond : 0);
        return;
      }
      await sleep(at - now);
      if (signal?.aborted) throw signal.reason ?? new Error("aborted");
    }
  }

  limited(retryAfter?: number): void {
    const now = this.now();
    if (now - this.lastLimitedAt > STRIKES_FORGOTTEN_MS) this.strikes = 0;
    this.lastLimitedAt = now;
    this.strikes = Math.min(this.strikes + 1, 7);
    const backoff = 1_000 * 2 ** (this.strikes - 1) * (0.75 + Math.random() / 2);
    this.pausedUntil = Math.max(this.pausedUntil, now + Math.min(this.limits.maxCooldownMs, Math.max(retryAfter ?? 0, backoff)));
  }
}

const gates = new Map<string, RpcGate>();

export function rpcGate(url: string, limits: RpcLimits = {}): RpcGate {
  let gate = gates.get(url);
  if (!gate) {
    gate = new RpcGate(limits);
    gates.set(url, gate);
  }
  return gate;
}

export type RetryOptions = {
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  timeoutMs?: number;
};
const DEFAULT_RETRY: Required<RetryOptions> = { retries: 6, baseDelayMs: 500, maxDelayMs: 8_000, timeoutMs: 30_000 };
const timedOut = (e: unknown) => e instanceof DOMException && e.name === "TimeoutError";
const RETRY_HTTP_STATUS = new Set([429, 502, 503, 504]);

export function retryDelayMs(e: unknown, attempt: number, opts: RetryOptions = {}): number | null {
  const o = { ...DEFAULT_RETRY, ...opts };
  if (attempt >= o.retries) return null;
  let retryAfterMs = 0;
  if (isSolanaError(e, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR)) {
    if (!RETRY_HTTP_STATUS.has(e.context.statusCode)) return null;
    const seconds = Number(e.context.headers?.get("retry-after"));
    if (Number.isFinite(seconds) && seconds > 0) retryAfterMs = seconds * 1_000;
  } else if (!(e instanceof TypeError) && !timedOut(e)) {
    return null;
  }
  const backoff = Math.min(o.maxDelayMs, o.baseDelayMs * 2 ** attempt);
  return Math.min(o.maxDelayMs, Math.max(retryAfterMs, backoff * (0.5 + Math.random() / 2)));
}

export function withRetries<T extends RpcTransport>(transport: T, opts: RetryOptions = {}, gate?: RpcGate): T {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_RETRY.timeoutMs;
  const retrying = async (config: Parameters<RpcTransport>[0]) => {
    for (let attempt = 0; ; attempt++) {
      if (gate) await gate.take(config.signal);
      const deadline = timeoutMs > 0 ? new AbortController() : undefined;
      const timer = deadline
        ? setTimeout(() => deadline.abort(new DOMException("The RPC request timed out", "TimeoutError")), timeoutMs)
        : undefined;
      try {
        const signal = deadline ? (config.signal ? AbortSignal.any([config.signal, deadline.signal]) : deadline.signal) : config.signal;
        return await transport({ ...config, signal });
      } catch (e) {
        const shared = gate !== undefined && rateLimited(e);
        if (shared) gate.limited(retryAfterMs(e));
        const delay = config.signal?.aborted ? null : retryDelayMs(e, attempt, opts);
        if (delay === null) throw e;
        if (!shared) await sleep(delay);
      } finally {
        clearTimeout(timer);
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

export class TransactionExpiredError extends TransactionFailedError {}

export class TransactionUnconfirmedError extends TransactionFailedError {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const LANDED = new Set(["confirmed", "finalized"]);

function mayHaveBeenSent(e: unknown): boolean {
  if (isSolanaError(e, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR)) return true;
  return !isSolanaError(e);
}

function failedOnChain(err: unknown, signature: string): TransactionFailedError {
  return new TransactionFailedError(`Transaction failed: ${JSON.stringify(err, bigintJson)}`, signature, undefined, customCodeFromTxError(err));
}

export type SignatureOutcome = { status: "confirmed" | "pending" | "expired" } | { status: "failed"; error: TransactionFailedError };

export async function signatureOutcome(rpc: SolanaRpc, signature: Signature, lastValidBlockHeight?: bigint): Promise<SignatureOutcome> {
  const expired =
    lastValidBlockHeight !== undefined && (await rpc.getBlockHeight({ commitment: "confirmed" }).send()) > lastValidBlockHeight;
  const { value } = await rpc.getSignatureStatuses([signature], { searchTransactionHistory: true }).send();
  const st = value[0];
  if (st?.err) return { status: "failed", error: failedOnChain(st.err, signature) };
  if (st?.confirmationStatus && LANDED.has(st.confirmationStatus)) return { status: "confirmed" };
  if (st) return { status: "pending" };
  return { status: expired ? "expired" : "pending" };
}

export async function sendAndConfirm(
  rpc: SolanaRpc,
  tx: Transaction,
  opts: { lastValidBlockHeight?: bigint; skipPreflight?: boolean; timeoutMs?: number; pollMs?: number; resendMs?: number } = {},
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
    if (!mayHaveBeenSent(e)) throw toTransactionError(e, signature);
  }
  const deadline = Date.now() + (opts.timeoutMs ?? 90_000);
  let lastSend = Date.now();
  while (Date.now() < deadline) {
    await sleep(opts.pollMs ?? 500);
    const st = await rpc
      .getSignatureStatuses([signature])
      .send()
      .then(
        (r) => r.value[0],
        () => undefined,
      );
    if (st?.err) throw failedOnChain(st.err, signature);
    if (st?.confirmationStatus && LANDED.has(st.confirmationStatus)) return signature;
    if (opts.lastValidBlockHeight !== undefined) {
      const height = await rpc
        .getBlockHeight({ commitment: "confirmed" })
        .send()
        .catch(() => undefined);
      if (height !== undefined && height > opts.lastValidBlockHeight) return settleAfterExpiry(rpc, signature);
    }
    if (Date.now() - lastSend > (opts.resendMs ?? 2_000)) {
      lastSend = Date.now();
      await send().catch(() => undefined);
    }
  }
  throw new TransactionUnconfirmedError("Timed out waiting for confirmation", signature);
}

async function settleAfterExpiry(rpc: SolanaRpc, signature: Signature): Promise<Signature> {
  let st;
  try {
    st = (await rpc.getSignatureStatuses([signature], { searchTransactionHistory: true }).send()).value[0];
  } catch {
    throw new TransactionUnconfirmedError("The blockhash expired and the final status check failed", signature);
  }
  if (st?.err) throw failedOnChain(st.err, signature);
  if (st?.confirmationStatus && LANDED.has(st.confirmationStatus)) return signature;
  if (st) throw new TransactionUnconfirmedError("The transaction was processed but is not confirmed yet", signature);
  throw new TransactionExpiredError("Transaction expired before confirmation", signature);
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
    const message = getVaultErrorMessage(code as VaultError);
    return message === "Error message not available in production bundles." ? undefined : message;
  } catch {
    return undefined;
  }
}

export function toTransactionError(e: unknown, signature?: string): TransactionFailedError {
  if (e instanceof TransactionFailedError) {
    const friendly = vaultErrorMessage(e.programErrorCode);
    if (!friendly || friendly === e.message) return e;
    const Kind = e.constructor as typeof TransactionFailedError;
    return new Kind(friendly, e.signature ?? signature, e.logs, e.programErrorCode);
  }
  let logs: readonly string[] | undefined;
  let code: number | undefined;
  const preflight = isSolanaError(e, SOLANA_ERROR__JSON_RPC__SERVER_ERROR_SEND_TRANSACTION_PREFLIGHT_FAILURE);
  let reason: string | undefined;
  let cur: unknown = e;
  for (let depth = 0; cur && depth < 6; depth++) {
    if (preflight && cur !== e && cur instanceof Error) {
      reason = isSolanaError(cur, SOLANA_ERROR__TRANSACTION_ERROR__BLOCKHASH_NOT_FOUND)
        ? "The RPC could not find this transaction’s blockhash. Request a fresh transaction and sign again."
        : cur.message;
    }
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
  const programMessage = logs?.find(line => line.includes("Error Message:"))?.split("Error Message:").at(-1)?.trim();
  return new TransactionFailedError(friendly ?? programMessage ?? reason ?? base, signature, logs, code);
}
