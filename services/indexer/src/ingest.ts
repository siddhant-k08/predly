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

export class Ingestor {
  private running = false;

  constructor(
    private readonly rpc: SolanaRpc,
    private readonly db: Db,
    private readonly programId: Address,
    private readonly log: Logger,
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

  async syncOnce(): Promise<number> {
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
      for (const s of fresh) {
        if (!s.err) events += await this.indexTransaction(s.signature, s.slot, s.blockTime);
        await this.setCursor(s.signature, s.slot);
      }
      if (fresh.length) this.log.info("indexed", { transactions: fresh.length, events });
      return fresh.length;
    } finally {
      this.running = false;
    }
  }

  private async indexTransaction(signature: Signature, slot: bigint, blockTime: bigint | null): Promise<number> {
    let tx = null;
    for (let attempt = 0; attempt < 5 && !tx; attempt++) {
      tx = await this.rpc
        .getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0, encoding: "json" })
        .send()
        .catch(() => null);
      if (!tx) await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
    if (!tx) {
      this.log.warn("transaction not found", { signature });
      return 0;
    }
    const events = parseVaultEvents(tx.meta?.logMessages ?? [], this.programId);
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
    return events.length;
  }
}
