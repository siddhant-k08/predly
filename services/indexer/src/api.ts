import cors from "@fastify/cors";
import { healthReport, SlidingWindow, waitText } from "@solpred/common";
import Fastify from "fastify";
import type { Db } from "./db";

type EventRow = {
  signature: string;
  seq: number;
  slot: number | string;
  block_time: number | string | null;
  tx_index: number | string | null;
  name: string;
  position: string | null;
  owner: string | null;
  market: string | null;
  data: string;
};

type Ev = {
  signature: string;
  slot: number;
  time: number | null;
  txIndex: number | null;
  name: string;
  position: string | null;
  owner: string | null;
  market: string | null;
  data: Record<string, any>;
};

function toEv(r: EventRow): Ev {
  return {
    signature: r.signature,
    slot: Number(r.slot),
    time: r.block_time === null ? null : Number(r.block_time),
    txIndex: r.tx_index === null || r.tx_index === undefined ? null : Number(r.tx_index),
    name: r.name,
    position: r.position,
    owner: r.owner,
    market: r.market,
    data: JSON.parse(r.data) as Record<string, any>,
  };
}

export const ORDER_ASC = "slot asc, coalesce(tx_index, 2147483647) asc, signature asc, seq asc";
export const ORDER_DESC = "slot desc, coalesce(tx_index, 2147483647) desc, signature desc, seq desc";

export const POSITION_EVENTS = ["PositionOpened", "MarginAdded", "PositionDeleveraged", "PositionReduced", "PositionClosed", "PositionLiquidated", "ClosingProcessed", "PositionSettled"];
export const POOL_EVENTS = ["LpDeposited", "LpWithdrawn", "PositionOpened", "PositionDeleveraged", "PositionReduced", "PositionClosed", "PositionLiquidated", "PositionSettled"];

export function limitOf(raw: string | undefined, fallback: number, max: number) {
  const n = raw !== undefined && /^\d+$/.test(raw) ? Number(raw) : 0;
  return n >= 1 ? Math.min(n, max) : fallback;
}

export async function createApi(
  db: Db,
  opts: { queueAlertSecs?: number; syncStuckSecs?: number; now?: () => number; readsPerIpMinute?: number; trustProxyHops?: number } = {},
) {
  const queueAlertSecs = opts.queueAlertSecs ?? Number(process.env.INDEXER_QUEUE_ALERT_SECS ?? 300);
  const syncStuckSecs = opts.syncStuckSecs ?? Number(process.env.INDEXER_SYNC_STUCK_SECS ?? 600);
  const now = opts.now ?? Date.now;
  const readsPerIpMinute = opts.readsPerIpMinute ?? Number(process.env.READS_PER_IP_MINUTE ?? 600);
  const hops = opts.trustProxyHops ?? Number(process.env.TRUST_PROXY_HOPS ?? 0);
  const app = Fastify({ logger: false, trustProxy: hops > 0 ? (_address: string, hop: number) => hop < hops : false });
  await app.register(cors, { origin: true });

  const reads = new SlidingWindow(readsPerIpMinute, 60_000);
  const prune = setInterval(() => reads.prune(now()), 60_000);
  prune.unref();
  app.addHook("onClose", async () => clearInterval(prune));
  app.addHook("preHandler", async (req, reply) => {
    if (req.method !== "GET" || req.routeOptions.url === "/health") return;
    const secs = reads.take(req.ip, now());
    if (!secs) return;
    return reply.code(429).header("retry-after", String(secs)).send({ error: `Too many requests from this network. Try again in ${waitText(secs)}.` });
  });

  const memo = new Map<string, { key: string; value: unknown }>();
  const untilEventsChange = async <T>(name: string, compute: () => Promise<T>): Promise<T> => {
    const [r] = await db.all<{ n: number | string; s: number | string | null; t: number | string }>("select count(*) as n, max(slot) as s, count(tx_index) as t from events");
    const key = `${r?.n}:${r?.s}:${r?.t}`;
    const hit = memo.get(name);
    if (hit && hit.key === key) return hit.value as T;
    const value = await compute();
    memo.set(name, { key, value });
    return value;
  };

  const query = async (where: string[], params: unknown[], limit: number) => {
    const sql = `select * from events ${where.length ? `where ${where.join(" and ")}` : ""} order by ${ORDER_DESC} limit ${limit}`;
    return (await db.all<EventRow>(sql, params)).map(toEv);
  };

  app.get("/health", async (_req, reply) => {
    const [c] = await db.all<{ n: number | string }>("select count(*) as n from events");
    const [cur] = await db.all<{ last_slot: number | string | null }>("select last_slot from cursor where id = 1");
    const [q] = await db.all<{ n: number | string; oldest: number | string | null }>("select count(*) as n, min(first_seen) as oldest from missed");
    const queued = Number(q?.n ?? 0);
    const oldestSecs = q?.oldest === null || q?.oldest === undefined ? null : Math.max(0, Math.round((now() - Number(q.oldest)) / 1000));
    const loops = healthReport(syncStuckSecs * 1000, now());
    const sync = loops.loops.sync;
    const stuck = sync !== undefined && sync.startedAgoMs > syncStuckSecs * 1000;
    const problems = [
      ...(oldestSecs !== null && oldestSecs > queueAlertSecs
        ? [`${queued} transaction${queued === 1 ? "" : "s"} not indexed yet, the oldest queued ${oldestSecs}s ago`]
        : []),
      ...loops.work.problems,
      ...(stuck ? [`sync last started ${Math.round(sync.startedAgoMs / 1000)}s ago`] : []),
    ];
    if (stuck) void reply.code(503);
    return {
      ok: !stuck,
      db: db.kind,
      events: Number(c?.n ?? 0),
      lastSlot: cur?.last_slot ? Number(cur.last_slot) : null,
      queued: { count: queued, oldestSecs },
      work: { ok: problems.length === 0, problems },
    };
  });

  app.get<{ Querystring: { owner?: string; market?: string; position?: string; name?: string; limit?: string } }>(
    "/api/events",
    async (req) => {
      const where: string[] = [];
      const params: unknown[] = [];
      for (const k of ["owner", "market", "position", "name"] as const) {
        if (req.query[k]) {
          where.push(`${k} = ?`);
          params.push(req.query[k]);
        }
      }
      return query(where, params, limitOf(req.query.limit, 200, 2000));
    },
  );

  app.get<{ Querystring: { market?: string; limit?: string } }>("/api/trades", async (req) => {
    const where = [`name in (${POSITION_EVENTS.map(() => "?").join(",")})`];
    const params: unknown[] = [...POSITION_EVENTS];
    if (req.query.market) {
      where.push("market = ?");
      params.push(req.query.market);
    }
    return query(where, params, limitOf(req.query.limit, 100, 2000));
  });

  app.get<{ Querystring: { owner?: string; limit?: string; before?: string; asOf?: string } }>("/api/positions/history", async (req) => {
    if (!req.query.owner) return [];
    const names = POSITION_EVENTS.map(() => "?").join(",");
    const limit = limitOf(req.query.limit, 200, 500);
    const asOf = req.query.asOf !== undefined && /^\d+$/.test(req.query.asOf) ? Number(req.query.asOf) : null;
    const cursor = /^(\d+):([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(req.query.before ?? "");
    const upTo = asOf === null ? "" : " and slot <= ?";
    const after = cursor ? " having max(slot) < ? or (max(slot) = ? and position < ?)" : "";
    const recent = await db.all<{ position: string; last_slot: number | string }>(
      `select position, max(slot) as last_slot from events where owner = ? and position is not null and name in (${names})${upTo} group by position${after} order by last_slot desc, position desc limit ${limit}`,
      [
        req.query.owner,
        ...POSITION_EVENTS,
        ...(asOf === null ? [] : [asOf]),
        ...(cursor ? [Number(cursor[1]), Number(cursor[1]), cursor[2]] : []),
      ],
    );
    if (recent.length === 0) return [];
    const ids = recent.map((r) => r.position);
    const evs = (
      await db.all<EventRow>(
        `select * from events where position in (${ids.map(() => "?").join(",")}) and name in (${names})${upTo} order by ${ORDER_ASC}`,
        [...ids, ...POSITION_EVENTS, ...(asOf === null ? [] : [asOf])],
      )
    ).map(toEv);
    const byPos = new Map<string, Record<string, any>>();
    for (const e of evs) {
      if (!e.position) continue;
      const row = byPos.get(e.position) ?? { position: e.position, market: e.market, status: "open", marginAdded: "0" };
      const d = e.data;
      switch (e.name) {
        case "PositionOpened":
          Object.assign(row, {
            outcome: d.outcome, shares: d.shares, entryPrice: d.entryPrice, notional: d.notional,
            marginIn: d.marginIn, openFee: d.openFee, leverageBps: d.leverageBps,
            openedAt: e.time, openSignature: e.signature,
          });
          break;
        case "MarginAdded":
          row.marginAdded = (BigInt(row.marginAdded) + BigInt(d.amount)).toString();
          break;
        case "PositionDeleveraged":
          Object.assign(row, {
            cutAt: e.time, cutPrice: d.markPrice, sharesAfterCut: d.sharesAfter,
            cutPnl: d.realizedPnl, cutFees: (BigInt(d.profitFee) + BigInt(d.holdingFee)).toString(),
            cutSignature: e.signature,
          });
          break;
        case "PositionReduced":
          Object.assign(row, {
            reduces: (row.reduces ?? 0) + 1,
            reducedPayout: (BigInt(row.reducedPayout ?? "0") + BigInt(d.toTrader)).toString(),
            reducedPnl: (BigInt(row.reducedPnl ?? "0") + BigInt(d.pnl)).toString(),
            lastReducePrice: d.exitPrice, sharesLeft: d.sharesLeft,
          });
          break;
        case "PositionClosed":
          Object.assign(row, { status: "closed", exitPrice: d.exitPrice, pnl: d.pnl, payout: d.toTrader, profitFee: d.profitFee, holdingFee: d.holdingFee, closedAt: e.time, closeSignature: e.signature });
          break;
        case "PositionLiquidated":
          if (d.full === false) {
            Object.assign(row, {
              partialLiquidations: (row.partialLiquidations ?? 0) + 1,
              lastPartialPrice: d.markPrice, lastPartialClosePrice: d.closePrice, sharesAfterPartial: d.sharesAfter,
              penalties: (BigInt(row.penalties ?? "0") + BigInt(d.penalty)).toString(),
            });
          } else {
            Object.assign(row, {
              status: "liquidated", exitPrice: d.markPrice, closePrice: d.closePrice ?? null, payout: d.returned ?? "0",
              penalties: (BigInt(row.penalties ?? "0") + BigInt(d.penalty ?? "0")).toString(),
              closedAt: e.time, closeSignature: e.signature,
            });
          }
          break;
        case "ClosingProcessed":
          if (d.cut) {
            Object.assign(row, {
              closing: "cut", cutAt: e.time, cutPrice: d.mark, sharesAfterCut: d.sharesAfter, cutSignature: e.signature,
            });
          } else {
            Object.assign(row, {
              closing: "closed", status: "closed", exitPrice: d.mark, payout: d.payout, unpaidLoss: d.unpaidLoss,
              closedAt: e.time, closeSignature: e.signature,
            });
          }
          break;
        case "PositionSettled":
          Object.assign(row, {
            status: d.voided ? "voided" : d.won ? "won" : "lost",
            exitPrice: d.voided ? null : d.won ? "1000000" : "0",
            pnl: d.pnl, payout: d.payout, profitFee: d.profitFee, holdingFee: d.holdingFee,
            closedAt: e.time, closeSignature: e.signature,
          });
          break;
      }
      byPos.set(e.position, row);
    }
    return recent.flatMap((r) => {
      const row = byPos.get(r.position);
      return row ? [{ ...row, lastSlot: Number(r.last_slot) }] : [];
    });
  });

  app.get("/api/pool/history", async () => untilEventsChange("pool history", async () => {
    const rows = (await db.all<EventRow>(
      `select * from events where name in (${POOL_EVENTS.map(() => "?").join(",")}) order by ${ORDER_ASC}`,
      POOL_EVENTS,
    )).map(toEv);
    let lpAssets = 0n;
    let reserved = 0n;
    let supply = 0n;
    const txsInSlot = new Map<number, Set<string>>();
    const unordered = new Set<number>();
    for (const e of rows) {
      txsInSlot.set(e.slot, (txsInSlot.get(e.slot) ?? new Set<string>()).add(e.signature));
      if (e.txIndex === null) unordered.add(e.slot);
    }
    const out: { t: number | null; lpAssets: string; reserved: string; lpSupply: string; sharePrice: number; ordered: boolean }[] = [];
    for (const e of rows) {
      const d = e.data;
      if (e.name === "LpDeposited" || e.name === "LpWithdrawn") {
        lpAssets = BigInt(d.lpAssets);
        supply = BigInt(d.lpSupply);
      } else {
        lpAssets = BigInt(d.poolLpAssets);
        reserved = BigInt(d.poolReserved);
      }
      const price = supply > 0n ? Number(((lpAssets + 1_000_000n) * 1_000_000n) / (supply + 1_000_000n)) / 1e6 : 1;
      const ordered = (txsInSlot.get(e.slot)?.size ?? 1) < 2 || !unordered.has(e.slot);
      out.push({ t: e.time, lpAssets: lpAssets.toString(), reserved: reserved.toString(), lpSupply: supply.toString(), sharePrice: price, ordered });
    }
    return out;
  }));

  app.get("/api/stats", async () => untilEventsChange("stats", async () => {
    const rows = (await db.all<EventRow>("select * from events")).map(toEv);
    let volume = 0n, opens = 0, cuts = 0, closes = 0, reduces = 0, liquidations = 0, partialLiquidations = 0, settlements = 0;
    let fees = 0n, penalties = 0n, traderPnl = 0n;
    for (const e of rows) {
      const d = e.data;
      if (e.name === "PositionOpened") { opens++; volume += BigInt(d.notional); fees += BigInt(d.openFee); }
      if (e.name === "PositionDeleveraged") { cuts++; fees += BigInt(d.profitFee) + BigInt(d.holdingFee); traderPnl += BigInt(d.realizedPnl); }
      if (e.name === "PositionClosed") { closes++; fees += BigInt(d.profitFee) + BigInt(d.holdingFee); traderPnl += BigInt(d.pnl); }
      if (e.name === "PositionReduced") { reduces++; fees += BigInt(d.profitFee) + BigInt(d.holdingFee); traderPnl += BigInt(d.pnl); }
      if (e.name === "PositionLiquidated") {
        if (d.full === false) partialLiquidations++;
        else liquidations++;
        penalties += BigInt(d.penalty ?? "0");
        traderPnl += BigInt(d.returned ?? "0") + BigInt(d.marginAfter ?? "0") - BigInt(d.margin);
      }
      if (e.name === "ClosingProcessed") {
        if (d.cut) cuts++;
        else closes++;
        traderPnl += BigInt(d.payout) + BigInt(d.marginAfter) - BigInt(d.marginBefore);
      }
      if (e.name === "PositionSettled") { settlements++; fees += BigInt(d.profitFee) + BigInt(d.holdingFee); traderPnl += BigInt(d.pnl); }
    }
    return {
      volume: volume.toString(), opens, cuts, closes, reduces, liquidations, partialLiquidations, settlements,
      fees: fees.toString(), penalties: penalties.toString(), traderPnl: traderPnl.toString(),
    };
  }));

  return app;
}
