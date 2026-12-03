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

async function parse<T>(res: Response): Promise<T> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
  }
  if (!res.ok) {
    const b = (body ?? {}) as { error?: string };
    throw new ApiError(b.error ?? `Request failed (${res.status})`, res.status, body as Record<string, unknown>);
  }
  return body as T;
}

export async function getJson<T>(url: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store" });
  } catch {
    throw new ApiError("Can't reach the service. Is it running?", 0);
  }
  return parse<T>(res);
}

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${PRICE_URL}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Can't reach the price service. Is it running?", 0);
  }
  return parse<T>(res);
}

export type SignFn = (txBase64: string) => Promise<string>;

export async function runServerTx<T extends { txId: string; transaction: string }>(
  sign: SignFn,
  path: string,
  body: Record<string, unknown>,
): Promise<{ built: T; signature: string }> {
  const built = await postJson<T>(path, body);
  const signed = await sign(built.transaction);
  const { signature } = await postJson<{ signature: string }>("/tx/submit", {
    txId: built.txId,
    transaction: signed,
  });
  return { built, signature };
}

export function explorerTx(signature: string): string {
  const custom = EXPLORER_CLUSTER === "localnet" ? "custom&customUrl=http%3A%2F%2F127.0.0.1%3A8899" : EXPLORER_CLUSTER;
  return `https://explorer.solana.com/tx/${signature}?cluster=${custom}`;
}

export function explorerAddress(address: string): string {
  const custom = EXPLORER_CLUSTER === "localnet" ? "custom&customUrl=http%3A%2F%2F127.0.0.1%3A8899" : EXPLORER_CLUSTER;
  return `https://explorer.solana.com/address/${address}?cluster=${custom}`;
}
