import type { Address, Signature } from "@solana/kit";
import type { Logger } from "@solpred/common";
import { parseVaultEvents, type SolanaRpc, type VaultEventRecord } from "@solpred/sdk";
import type { Db } from "./db";

function toJsonValue(v: unknown): unknown {
  if (typeof v === "bigint") return v.toString();
  if (v instanceof Uint8Array) return Buffer.from(v).toString("hex");
  if (Array.isArray(v)) return v.map(toJsonValue);
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([k]) => k !== "discriminator")
        .map(([k, x]) => [k, toJsonValue(x)]),
    );
  }
  return v;
}

function keys(ev: VaultEventRecord): { position: string | null; owner: string | null; market: string | null } {
  const d = ev.data as Record<string, unknown>;
  const s = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : null);
  return { position: s("position"), owner: s("owner") ?? s("user"), market: s("market") };
}

export const RETRY_BASE_MS = 5_000;
export const RETRY_MAX_MS = 10 * 60_000;

export function nextRetryDelayMs(attempts: number): number {
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1));
}

type Fetched = { events: number } | { error: string };

type MissedRow = { signature: string; slot: number | string; block_time: number | string | null; attempts: number | string };

export const ORDER_RETRY_MS = 10 * 60_000;
export const ORDER_BACKLOG_PER_SYNC = 5;

export class Ingestor {
  private running = false;
  private readonly orderRetryAt = new Map<string, number>();

  constructor(
    private readonly rpc: SolanaRpc,
    private readonly db: Db,
    private readonly programId: Address,
    private readonly log: Logger,
    private readonly fetchAttempts = 5,
    private readonly fetchDelayMs = 400,
  ) {}

  private async cursor(): Promise<string | null> {
    const rows = await this.db.all<{ last_signature: string | null }>("select last_signature from cursor where id = 1");
    return rows[0]?.last_signature ?? null;
  }

  private async setCursor(sig: string, slot: bigint) {
    await this.db.run(
      "insert into cursor(id, last_signature, last_slot) values (1, ?, ?) on conflict (id) do update set last_signature = excluded.last_signature, last_slot = excluded.last_slot",
      [sig, Number(slot)],
    );
  }

  async syncOnce(now = Date.now()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const until = (await this.cursor()) ?? undefined;
      const fresh: { signature: Signature; slot: bigint; err: unknown; blockTime: bigint | null }[] = [];
      let before: Signature | undefined;
      for (;;) {
        const page = await this.rpc
          .getSignaturesForAddress(this.programId, {
            limit: 1000,
            commitment: "confirmed",
            ...(until ? { until: until as Signature } : {}),
            ...(before ? { before } : {}),
          })
          .send();
        fresh.push(...(page as unknown as typeof fresh));
        if (page.length < 1000) break;
        before = page[page.length - 1]!.signature;
      }
      fresh.reverse();
      let events = 0;
      let queued = 0;
      // Event inserts and retry entries are idempotent. A crash replays at most one checkpoint.
      for (const [i, s] of fresh.entries()) {
        if (!s.err) {
          const got = await this.indexTransaction(s.signature, s.slot, s.blockTime, this.fetchAttempts);
          if ("error" in got) {
            queued++;
            await this.queue(s.signature, s.slot, s.blockTime, got.error, now);
          } else {
            events += got.events;
            await this.orderSlot(s.slot, now);
          }
        }
        if ((i + 1) % 100 === 0 || i + 1 === fresh.length) await this.setCursor(s.signature, s.slot);
      }
      if (fresh.length) this.log.info("indexed", { transactions: fresh.length, events, queued });
      await this.retryQueued(now);
      await this.orderBacklog(now);
      return fresh.length;
    } finally {
      this.running = false;
    }
  }

  private async queue(signature: Signature, slot: bigint, blockTime: bigint | null, error: string, now: number) {
    this.log.warn("transaction not readable yet, queued for retry", { signature, err: error });
    await this.db.run(
      "insert into missed(signature, slot, block_time, attempts, first_seen, next_try, last_error) values (?, ?, ?, ?, ?, ?, ?) on conflict (signature) do nothing",
      [signature, Number(slot), blockTime === null ? null : Number(blockTime), 1, now, now + nextRetryDelayMs(1), error],
    );
  }

  async retryQueued(now = Date.now()): Promise<number> {
    const due = await this.db.all<MissedRow>(
      "select signature, slot, block_time, attempts from missed where next_try <= ? order by slot asc limit 25",
      [now],
    );
    let recovered = 0;
    for (const m of due) {
      const got = await this.indexTransaction(m.signature as Signature, BigInt(m.slot), m.block_time === null ? null : BigInt(m.block_time), 1);
      if ("error" in got) {
        const attempts = Number(m.attempts) + 1;
        await this.db.run("update missed set attempts = ?, next_try = ?, last_error = ? where signature = ?", [
          attempts,
          now + nextRetryDelayMs(attempts),
          got.error,
          m.signature,
        ]);
      } else {
        await this.db.run("delete from missed where signature = ?", [m.signature]);
        await this.orderSlot(BigInt(m.slot), now);
        recovered++;
        this.log.info("indexed a queued transaction", { signature: m.signature, events: got.events, attempts: Number(m.attempts) + 1 });
      }
    }
    return recovered;
  }

  async orderSlot(slot: bigint, now = Date.now()): Promise<boolean> {
    const key = slot.toString();
    const unordered = await this.db.all<{ signature: string }>("select distinct signature from events where slot = ? and tx_index is null", [Number(slot)]);
    if (unordered.length === 0) return true;
    const [count] = await this.db.all<{ n: number | string }>("select count(distinct signature) as n from events where slot = ?", [Number(slot)]);
    if (Number(count?.n ?? 0) < 2) return true;
    let order: readonly string[] | null = null;
    try {
      const block = await this.rpc
        .getBlock(slot, { commitment: "confirmed", transactionDetails: "signatures", rewards: false, maxSupportedTransactionVersion: 1 })
        .send();
      order = block ? (block.signatures as readonly string[]) : null;
    } catch (e) {
      this.log.warn("block order not readable, same-slot events keep an unresolved order for now", { slot: key, err: e as Error });
    }
    if (!order) {
      this.orderRetryAt.set(key, now + ORDER_RETRY_MS);
      return false;
    }
    for (const { signature } of unordered) {
      const index = order.indexOf(signature);
      if (index >= 0) await this.db.run("update events set tx_index = ? where signature = ?", [index, signature]);
    }
    this.orderRetryAt.delete(key);
    return true;
  }

  async orderBacklog(now = Date.now(), budget = ORDER_BACKLOG_PER_SYNC): Promise<number> {
    const slots = await this.db.all<{ slot: number | string }>(
      "select slot from events group by slot having count(distinct signature) > 1 and sum(case when tx_index is null then 1 else 0 end) > 0 order by slot desc limit 200",
    );
    let ordered = 0;
    for (const { slot } of slots) {
      if (ordered >= budget) break;
      if ((this.orderRetryAt.get(String(slot)) ?? 0) > now) continue;
      if (await this.orderSlot(BigInt(slot), now)) ordered++;
    }
    return ordered;
  }

  private async indexTransaction(signature: Signature, slot: bigint, blockTime: bigint | null, attempts: number): Promise<Fetched> {
    let tx = null;
    let error = "not returned by the RPC";
    for (let attempt = 0; attempt < attempts && !tx; attempt++) {
      tx = await this.rpc
        .getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 1, encoding: "json" })
        .send()
        .catch((e: unknown) => {
          error = e instanceof Error ? e.message : String(e);
          return null;
        });
      if (!tx && attempt + 1 < attempts) await new Promise((r) => setTimeout(r, this.fetchDelayMs * (attempt + 1)));
    }
    if (!tx) return { error };
    const logs = tx.meta?.logMessages ?? [];
    if (logs.some((l) => l.startsWith("Log truncated"))) {
      this.log.error("program logs were truncated, events in this transaction may be missing", { signature });
    }
    const events = parseVaultEvents(logs, this.programId);
    let seq = 0;
    for (const ev of events) {
      const k = keys(ev);
      await this.db.run(
        "insert into events(signature, seq, slot, block_time, name, position, owner, market, data) values (?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict do nothing",
        [
          signature,
          seq++,
          Number(slot),
          blockTime === null ? null : Number(blockTime),
          ev.name,
          k.position,
          k.owner,
          k.market,
          JSON.stringify(toJsonValue(ev.data)),
        ],
      );
    }
    return { events: events.length };
  }
}
