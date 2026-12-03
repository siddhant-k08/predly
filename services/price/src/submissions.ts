import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { Signature } from "@solana/kit";
import { workFail, workOk } from "@solpred/common";
import { signatureOutcome, toTransactionError, type SolanaRpc } from "@solpred/sdk";

export type SubmissionStatus = "pending" | "confirmed" | "failed" | "expired";

export type SubmissionMeta = {
  kind: string;
  owner: string;
  market?: string;
  outcome?: number;
  price?: string;
  priceTs?: number;
  position?: string;
};

export type Submission = {
  txId: string;
  signature: Signature;
  lastValidBlockHeight: bigint;
  status: SubmissionStatus;
  error: string | null;
  createdAt: number;
  updatedAt: number;
  meta?: SubmissionMeta;
};

export const SUBMISSION_TTL_MS = 15 * 60_000;
export const EXPIRED_MESSAGE = "The transaction expired before it landed, so nothing changed. Try again.";

export const JOURNAL_WORK = "submission journal";

export class JournalError extends Error {}

type Stored = Omit<Submission, "lastValidBlockHeight"> & { lastValidBlockHeight: string };

const toStored = (s: Submission): Stored => ({ ...s, lastValidBlockHeight: s.lastValidBlockHeight.toString() });
const fromStored = (r: Stored): Submission => ({ ...r, lastValidBlockHeight: BigInt(r.lastValidBlockHeight) });

export class Submissions {
  private readonly items = new Map<string, Submission>();

  constructor(
    private readonly file?: string,
    now = Date.now(),
  ) {
    if (!file || !existsSync(file)) return;
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const s = fromStored(JSON.parse(line) as Stored);
        this.items.set(s.txId, s);
      } catch {
        continue;
      }
    }
    this.prune(now);
    this.compact();
  }

  start(txId: string, signature: Signature, lastValidBlockHeight: bigint, now = Date.now(), meta?: SubmissionMeta): Submission {
    const s: Submission = { txId, signature, lastValidBlockHeight, status: "pending", error: null, createdAt: now, updatedAt: now, meta };
    this.write(s);
    this.items.set(txId, s);
    return s;
  }

  settle(txId: string, status: Exclude<SubmissionStatus, "pending">, error: string | null = null, now = Date.now()): Submission | undefined {
    const s = this.items.get(txId);
    if (!s || s.status !== "pending") return s;
    const next: Submission = { ...s, status, error, updatedAt: now };
    this.items.set(txId, next);
    try {
      this.write(next);
    } catch {
      return next;
    }
    return next;
  }

  get(txId: string): Submission | undefined {
    return this.items.get(txId);
  }

  pending(): Submission[] {
    return [...this.items.values()].filter((s) => s.status === "pending");
  }

  async resolve(txId: string, rpc: SolanaRpc, now = Date.now()): Promise<{ submission: Submission | undefined; settledNow: boolean }> {
    const s = this.items.get(txId);
    if (!s || s.status !== "pending") return { submission: s, settledNow: false };
    const o = await signatureOutcome(rpc, s.signature, s.lastValidBlockHeight);
    const current = this.items.get(txId);
    if (o.status === "pending" || !current || current.status !== "pending") return { submission: current, settledNow: false };
    const error = o.status === "failed" ? toTransactionError(o.error).message : o.status === "expired" ? EXPIRED_MESSAGE : null;
    return { submission: this.settle(txId, o.status, error, now), settledNow: true };
  }

  async refresh(txId: string, rpc: SolanaRpc, now = Date.now()): Promise<Submission | undefined> {
    return (await this.resolve(txId, rpc, now)).submission;
  }

  prune(now = Date.now(), ttlMs = SUBMISSION_TTL_MS): void {
    let removed = false;
    for (const [id, s] of this.items) {
      const age = now - s.createdAt;
      if ((s.status !== "pending" && age > ttlMs) || age > 2 * ttlMs) {
        this.items.delete(id);
        removed = true;
      }
    }
    if (removed) this.compact();
  }

  private write(s: Submission): void {
    if (!this.file) return;
    try {
      appendFileSync(this.file, `${JSON.stringify(toStored(s))}\n`);
    } catch (e) {
      workFail(JOURNAL_WORK, e);
      throw new JournalError(`The submission journal can't be written: ${(e as Error).message}`);
    }
    workOk(JOURNAL_WORK);
  }

  private compact(): void {
    if (!this.file) return;
    try {
      const tmp = `${this.file}.tmp`;
      const lines = [...this.items.values()].map((s) => JSON.stringify(toStored(s)));
      writeFileSync(tmp, lines.length ? `${lines.join("\n")}\n` : "");
      renameSync(tmp, this.file);
    } catch (e) {
      workFail(JOURNAL_WORK, e);
      return;
    }
    workOk(JOURNAL_WORK);
  }
}
