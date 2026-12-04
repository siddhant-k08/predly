export type PendingTx = { txId: string; path: string; signed?: string; createdAt: number; market?: string };

const KEY = "solpred:pending-tx:v1";
export const PENDING_MAX_AGE_MS = 15 * 60_000;

export const TX_LABELS: Record<string, string> = {
  "/tx/open": "Opening a position",
  "/tx/close": "Closing a position",
  "/tx/reduce": "Partly closing a position",
  "/tx/add-margin": "Adding margin",
  "/tx/faucet": "Faucet claim",
  "/tx/lp-deposit": "Pool deposit",
  "/tx/lp-withdraw": "Pool withdrawal",
};

export const activeTx = new Set<string>();

const listeners = new Set<() => void>();

export function subscribePending(listener: () => void): () => void {
  listeners.add(listener);
  const fromOtherTab = (e: StorageEvent) => {
    if (e.key === KEY) listener();
  };
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") window.addEventListener("storage", fromOtherTab);
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined" && typeof window.removeEventListener === "function") window.removeEventListener("storage", fromOtherTab);
  };
}

function store(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function read(now = Date.now()): PendingTx[] {
  const s = store();
  if (!s) return [];
  try {
    const list = JSON.parse(s.getItem(KEY) ?? "[]") as PendingTx[];
    return Array.isArray(list) ? list.filter((p) => p && typeof p.txId === "string" && now - p.createdAt < PENDING_MAX_AGE_MS) : [];
  } catch {
    return [];
  }
}

function write(list: PendingTx[]): void {
  const s = store();
  if (!s) return;
  const before = s.getItem(KEY);
  try {
    if (list.length === 0) s.removeItem(KEY);
    else s.setItem(KEY, JSON.stringify(list));
  } catch {
    return;
  }
  if (s.getItem(KEY) !== before) listeners.forEach((l) => l());
}

export function rememberPending(entry: PendingTx): void {
  write([...read().filter((p) => p.txId !== entry.txId), entry]);
}

export function forgetPending(txId: string): void {
  write(read().filter((p) => p.txId !== txId));
}

export function pendingOpenOn(market: string, now = Date.now()): string | null {
  return read(now).find((p) => p.path === "/tx/open" && p.market === market)?.txId ?? null;
}

export function pendingTxs(now = Date.now()): PendingTx[] {
  const list = read(now);
  write(list);
  return list;
}
