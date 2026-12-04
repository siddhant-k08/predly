import { activeTx, forgetPending, rememberPending } from "./pending-tx";

export const PRICE_URL = process.env.NEXT_PUBLIC_PRICE_SERVICE_URL ?? "http://127.0.0.1:8787";
export const INDEXER_URL = process.env.NEXT_PUBLIC_INDEXER_URL ?? "http://127.0.0.1:8788";
export const EXPLORER_CLUSTER = process.env.NEXT_PUBLIC_EXPLORER_CLUSTER ?? "devnet";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const REQUEST_DEADLINES = { readMs: 15_000, writeMs: 20_000 };
const TIMED_OUT = "The service didn't answer in time. Try again.";

async function parse<T>(res: Response, signal: AbortSignal): Promise<T> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    if (signal.aborted) throw new ApiError(TIMED_OUT, 0, { timedOut: true });
  }
  if (!res.ok) {
    const b = (body ?? {}) as { error?: string };
    throw new ApiError(b.error ?? `Request failed (${res.status})`, res.status, body as Record<string, unknown>);
  }
  return body as T;
}

async function call<T>(url: string, init: RequestInit, timeoutMs: number, unreachable: string): Promise<T> {
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), timeoutMs);
  try {
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: deadline.signal });
    } catch {
      throw deadline.signal.aborted ? new ApiError(TIMED_OUT, 0, { timedOut: true }) : new ApiError(unreachable, 0);
    }
    return await parse<T>(res, deadline.signal);
  } finally {
    clearTimeout(timer);
  }
}

export async function getJson<T>(url: string): Promise<T> {
  return call<T>(url, { cache: "no-store" }, REQUEST_DEADLINES.readMs, "Can't reach the service. Is it running?");
}

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  return call<T>(
    `${PRICE_URL}${path}`,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    REQUEST_DEADLINES.writeMs,
    "Can't reach the price service. Is it running?",
  );
}

export type SignFn = (txBase64: string) => Promise<string>;

export class TxUnconfirmedError extends ApiError {
  constructor(
    message: string,
    readonly signature?: string,
    readonly lost = false,
  ) {
    super(message, 0);
  }
}

type SubmitResult = { txId: string; signature: string; status?: "confirmed" | "pending" };
type TxStatus = { txId: string; status: "unsubmitted" | "pending" | "confirmed" | "failed" | "expired"; signature?: string; error?: string | null };

const STATUS_POLL_MS = 2_000;
const STATUS_WAIT_MS = 120_000;
const UNCONFIRMED = "Still waiting for the network to confirm it. Check your portfolio before trying again.";

function unknownSubmitOutcome(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 0 ||
    (e.status >= 500 && e.details?.submitted !== false && e.details?.stale !== true));
}

async function waitForOutcome(txId: string, signed: string | null, known?: string): Promise<string> {
  const deadline = Date.now() + STATUS_WAIT_MS;
  let signature = known;
  let resent = false;
  while (Date.now() < deadline) {
    let s: TxStatus | null = null;
    try {
      s = await getJson<TxStatus>(`${PRICE_URL}/tx/status?txId=${encodeURIComponent(txId)}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        throw new TxUnconfirmedError("We lost track of this transaction. Check your portfolio before trying again.", signature, true);
      }
    }
    if (s) {
      signature = s.signature ?? signature;
      if (s.status === "confirmed" && s.signature) return s.signature;
      if (s.status === "failed") throw new ApiError(s.error ?? "Transaction failed", 422, { signature: s.signature });
      if (s.status === "expired") throw new ApiError(s.error ?? "The transaction expired before it landed. Try again.", 409);
      if (s.status === "unsubmitted" && signed !== null && !resent) {
        resent = true;
        const r = await postJson<SubmitResult>("/tx/submit", { txId, transaction: signed }).catch((e: unknown) => {
          if (!unknownSubmitOutcome(e)) throw e;
          return null;
        });
        if (r && r.status !== "pending") return r.signature;
        signature = r?.signature ?? signature;
        continue;
      }
    }
    await new Promise((r) => setTimeout(r, STATUS_POLL_MS));
  }
  throw new TxUnconfirmedError(UNCONFIRMED, signature);
}

export type TxStage = "Preparing transaction…" | "Waiting for wallet…" | "Confirming…";

export async function runServerTx<T extends { txId: string; transaction: string }>(
  sign: SignFn,
  path: string,
  body: Record<string, unknown>,
  opts: { onPending?: () => void; onStage?: (stage: TxStage) => void } = {},
): Promise<{ built: T; signature: string }> {
  opts.onStage?.("Preparing transaction…");
  const built = await postJson<T>(path, body);
  opts.onStage?.("Waiting for wallet…");
  const signed = await sign(built.transaction);
  opts.onStage?.("Confirming…");
  const txId = built.txId;
  rememberPending({ txId, path, signed, createdAt: Date.now(), market: typeof body.market === "string" ? body.market : undefined });
  activeTx.add(txId);
  try {
    let res: SubmitResult | null = null;
    try {
      res = await postJson<SubmitResult>("/tx/submit", { txId, transaction: signed });
    } catch (e) {
      if (!unknownSubmitOutcome(e)) throw e;
    }
    let signature: string;
    if (res && res.status !== "pending") {
      signature = res.signature;
    } else {
      opts.onPending?.();
      signature = await waitForOutcome(txId, signed, res?.signature);
    }
    forgetPending(txId);
    return { built, signature };
  } catch (e) {
    if (!(e instanceof TxUnconfirmedError) || e.lost) forgetPending(txId);
    throw e;
  } finally {
    activeTx.delete(txId);
  }
}

export async function followPendingTx(txId: string, signed?: string): Promise<string> {
  return waitForOutcome(txId, signed ?? null);
}

export function explorerTx(signature: string): string {
  const custom = EXPLORER_CLUSTER === "localnet" ? "custom&customUrl=http%3A%2F%2F127.0.0.1%3A8899" : EXPLORER_CLUSTER;
  return `https://explorer.solana.com/tx/${signature}?cluster=${custom}`;
}

export function explorerAddress(address: string): string {
  const custom = EXPLORER_CLUSTER === "localnet" ? "custom&customUrl=http%3A%2F%2F127.0.0.1%3A8899" : EXPLORER_CLUSTER;
  return `https://explorer.solana.com/address/${address}?cluster=${custom}`;
}
