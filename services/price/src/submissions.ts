import type { Signature } from "@solana/kit";
import { signatureOutcome, toTransactionError, type SolanaRpc } from "@solpred/sdk";

export type SubmissionStatus = "pending" | "confirmed" | "failed" | "expired";

export type Submission = {
  txId: string;
  signature: Signature;
  lastValidBlockHeight: bigint;
  status: SubmissionStatus;
  error: string | null;
  createdAt: number;
  updatedAt: number;
};

export const SUBMISSION_TTL_MS = 15 * 60_000;
export const EXPIRED_MESSAGE = "The transaction expired before it landed, so nothing changed. Try again.";

export class Submissions {
  private readonly items = new Map<string, Submission>();

  start(txId: string, signature: Signature, lastValidBlockHeight: bigint, now = Date.now()): Submission {
    const s: Submission = { txId, signature, lastValidBlockHeight, status: "pending", error: null, createdAt: now, updatedAt: now };
    this.items.set(txId, s);
    return s;
  }

  settle(txId: string, status: Exclude<SubmissionStatus, "pending">, error: string | null = null, now = Date.now()): Submission | undefined {
    const s = this.items.get(txId);
    if (!s || s.status !== "pending") return s;
    const next: Submission = { ...s, status, error, updatedAt: now };
    this.items.set(txId, next);
    return next;
  }

  get(txId: string): Submission | undefined {
    return this.items.get(txId);
  }

  async refresh(txId: string, rpc: SolanaRpc, now = Date.now()): Promise<Submission | undefined> {
    const s = this.items.get(txId);
    if (!s || s.status !== "pending") return s;
    const o = await signatureOutcome(rpc, s.signature, s.lastValidBlockHeight);
    if (o.status === "pending") return s;
    if (o.status === "failed") return this.settle(txId, "failed", toTransactionError(o.error).message, now);
    return this.settle(txId, o.status, o.status === "expired" ? EXPIRED_MESSAGE : null, now);
  }

  prune(now = Date.now(), ttlMs = SUBMISSION_TTL_MS): void {
    for (const [id, s] of this.items) {
      const age = now - s.createdAt;
      if ((s.status !== "pending" && age > ttlMs) || age > 2 * ttlMs) this.items.delete(id);
    }
  }
}
