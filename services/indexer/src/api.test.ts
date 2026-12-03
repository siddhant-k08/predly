import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { createApi } from "./api";
import { openDb, type Db } from "./db";

const dir = mkdtempSync(path.join(tmpdir(), "solpred-indexer-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const OWNER = "Owner1111111111111111111111111111111111111";
const MARKET = "Market111111111111111111111111111111111111";
const POS = "Pos11111111111111111111111111111111111111111";

let seq = 0;
async function insert(db: Db, slot: number, name: string, data: Record<string, unknown>) {
  await db.run(
    "insert into events(signature, seq, slot, block_time, name, position, owner, market, data) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [`sig-${slot}`, seq++, slot, 1_700_000_000 + slot, name, POS, OWNER, MARKET, JSON.stringify(data)],
  );
}

async function seeded() {
  const db = await openDb(`sqlite:${path.join(dir, `t${seq}.db`)}`, "/");
  await insert(db, 1, "PositionOpened", {
    outcome: 0, shares: "400000000", entryPrice: "500000", notional: "200000000", marginIn: "100000000",
    openFee: "200000", leverageBps: 20_000, poolLpAssets: "1000200000", poolReserved: "200000000",
  });
  await insert(db, 2, "PositionDeleveraged", {
    markPrice: "600000", sharesBefore: "400000000", sharesAfter: "230105551", marginBefore: "99800000",
    marginAfter: "115090499", realizedPnl: "16989444", profitFee: "1698945", holdingFee: "0",
    poolLpAssets: "984399818", poolReserved: "115052776",
  });
  await insert(db, 3, "PositionSettled", {
    won: true, voided: false, pnl: "115052776", payout: "218638000", profitFee: "11505278", holdingFee: "0",
    poolLpAssets: "880000000", poolReserved: "0",
  });
  return createApi(db);
}

test("a cut to 1x shows in the position's history, and the settlement after it", async () => {
  const app = await seeded();
  const res = await app.inject({ url: `/api/positions/history?owner=${OWNER}` });
  const [row] = res.json() as Record<string, unknown>[];
  assert.equal(row!.status, "won");
  assert.equal(row!.shares, "400000000", "the size it was opened with");
  assert.equal(row!.sharesAfterCut, "230105551");
  assert.equal(row!.cutPrice, "600000");
  assert.equal(row!.cutPnl, "16989444");
  assert.equal(row!.cutFees, "1698945");
  assert.equal(row!.cutSignature, "sig-2");
});

test("cuts appear in a market's trades, the pool history and the stats", async () => {
  const app = await seeded();
  const trades = (await app.inject({ url: `/api/trades?market=${MARKET}` })).json() as { name: string }[];
  assert.deepEqual(trades.map((t) => t.name), ["PositionSettled", "PositionDeleveraged", "PositionOpened"]);

  const pool = (await app.inject({ url: "/api/pool/history" })).json() as { lpAssets: string; reserved: string }[];
  assert.equal(pool.length, 3);
  assert.deepEqual(pool[1], { ...pool[1], lpAssets: "984399818", reserved: "115052776" });

  const stats = (await app.inject({ url: "/api/stats" })).json() as Record<string, unknown>;
  assert.equal(stats.cuts, 1);
  assert.equal(stats.settlements, 1);
  assert.equal(stats.fees, String(200_000 + 1_698_945 + 11_505_278));
  assert.equal(stats.traderPnl, String(16_989_444 + 115_052_776));
});

test("a partial liquidation keeps the position open; the full one after it records what came back", async () => {
  const db = await openDb(`sqlite:${path.join(dir, `liq${seq}.db`)}`, "/");
  await insert(db, 1, "PositionOpened", {
    outcome: 0, shares: "1000000000", entryPrice: "400000", notional: "400000000", marginIn: "100000000",
    openFee: "400000", leverageBps: 40_000, poolLpAssets: "100000400000", poolReserved: "600000000",
  });
  await insert(db, 2, "PositionLiquidated", {
    full: false, markPrice: "375500", closePrice: "337950", margin: "99600000", marginAfter: "68575000",
    sharesAfter: "500000000", penalty: "18775000", returned: "0", poolLpAssets: "100031425000", poolReserved: "300000000",
  });
  await insert(db, 3, "PositionLiquidated", {
    full: true, markPrice: "300000", closePrice: "290000", margin: "68575000", marginAfter: "0",
    sharesAfter: "0", penalty: "5000000", returned: "5000000", poolLpAssets: "100095000000", poolReserved: "0",
  });
  const app = await createApi(db);
  const [row] = (await app.inject({ url: `/api/positions/history?owner=${OWNER}` })).json() as Record<string, unknown>[];
  assert.equal(row!.status, "liquidated");
  assert.equal(row!.payout, "5000000");
  assert.equal(row!.partialLiquidations, 1);
  assert.equal(row!.lastPartialClosePrice, "337950");
  assert.equal(row!.penalties, "23775000");
  const stats = (await app.inject({ url: "/api/stats" })).json() as Record<string, unknown>;
  assert.deepEqual([stats.liquidations, stats.partialLiquidations, stats.penalties], [1, 1, "23775000"]);
  assert.equal(stats.traderPnl, String(-(99_600_000 - 68_575_000) - (68_575_000 - 5_000_000)));
});

test("hackathon-v1 liquidation events (no new fields) still count as all margin lost", async () => {
  const db = await openDb(`sqlite:${path.join(dir, `v1${seq}.db`)}`, "/");
  await insert(db, 1, "PositionLiquidated", { markPrice: "300000", margin: "99600000", poolLpAssets: "1", poolReserved: "0" });
  const app = await createApi(db);
  const stats = (await app.inject({ url: "/api/stats" })).json() as Record<string, unknown>;
  assert.deepEqual([stats.liquidations, stats.traderPnl], [1, "-99600000"]);
});

test("a busy trader's old position keeps the side and amount it was opened with", async () => {
  const db = await openDb(`sqlite:${path.join(dir, `busy${seq++}.db`)}`, "/");
  const put = (signature: string, slot: number, name: string, position: string, data: Record<string, unknown>) =>
    db.run(
      "insert into events(signature, seq, slot, block_time, name, position, owner, market, data) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [signature, 0, slot, 1_700_000_000 + slot, name, position, OWNER, MARKET, JSON.stringify(data)],
    );
  const OLD = "Old1111111111111111111111111111111111111111";
  const BUSY = "Busy111111111111111111111111111111111111111";
  await put("open-old", 1, "PositionOpened", OLD, {
    outcome: 1, shares: "100000000", entryPrice: "500000", notional: "50000000", marginIn: "50000000",
    openFee: "50000", leverageBps: 10_000, poolLpAssets: "1", poolReserved: "1",
  });
  await put("open-busy", 2, "PositionOpened", BUSY, {
    outcome: 0, shares: "1", entryPrice: "500000", notional: "1", marginIn: "1", openFee: "0", leverageBps: 10_000, poolLpAssets: "1", poolReserved: "1",
  });
  for (let i = 0; i < 2_100; i++) await put(`margin-${i}`, 3 + i, "MarginAdded", BUSY, { amount: "1" });
  await put("close-old", 5_000, "PositionClosed", OLD, {
    exitPrice: "400000", pnl: "10000000", toTrader: "59000000", profitFee: "1000000", holdingFee: "0", poolLpAssets: "1", poolReserved: "0",
  });

  const app = await createApi(db);
  const rows = (await app.inject({ url: `/api/positions/history?owner=${OWNER}` })).json() as Record<string, unknown>[];
  const old = rows.find((r) => r.position === OLD);
  assert.equal(old?.status, "closed");
  assert.equal(old?.outcome, 1, "still NO, read from its opening event");
  assert.equal(old?.marginIn, "50000000");
  const busy = rows.find((r) => r.position === BUSY);
  assert.equal(busy?.marginAdded, "2100");
});

test("partial closes stay on the position's row; its final close keeps its own payout and the stats count both", async () => {
  const db = await openDb(`sqlite:${path.join(dir, `reduce${seq}.db`)}`, "/");
  await insert(db, 1, "PositionOpened", {
    outcome: 0, shares: "1000000000", entryPrice: "400000", notional: "400000000", marginIn: "100000000",
    openFee: "400000", leverageBps: 40_000, poolLpAssets: "100000400000", poolReserved: "600000000",
  });
  await insert(db, 2, "PositionReduced", {
    entryPrice: "400000", exitPrice: "450000", sharesClosed: "250000000", sharesLeft: "750000000", marginClosed: "24900000",
    marginLeft: "74700000", pnl: "12500000", profitFee: "1250000", holdingFee: "1000", toTrader: "36149000", toProtocol: "375000",
    poolLpAssets: "99988776000", poolReserved: "450000000",
  });
  await insert(db, 3, "PositionReduced", {
    entryPrice: "400000", exitPrice: "460000", sharesClosed: "250000000", sharesLeft: "500000000", marginClosed: "24900000",
    marginLeft: "49800000", pnl: "15000000", profitFee: "1500000", holdingFee: "1000", toTrader: "38399000", toProtocol: "450000",
    poolLpAssets: "99974000000", poolReserved: "300000000",
  });
  await insert(db, 4, "PositionClosed", {
    shares: "500000000", entryPrice: "400000", exitPrice: "470000", margin: "49800000", pnl: "35000000", profitFee: "3500000",
    holdingFee: "2000", toTrader: "81298000", toProtocol: "1050000", poolLpAssets: "99942000000", poolReserved: "0",
  });
  const app = await createApi(db);
  const [row] = (await app.inject({ url: `/api/positions/history?owner=${OWNER}` })).json() as Record<string, unknown>[];
  assert.equal(row!.status, "closed");
  assert.equal(row!.payout, "81298000");
  assert.deepEqual([row!.reduces, row!.reducedPayout, row!.reducedPnl, row!.lastReducePrice, row!.sharesLeft], [2, "74548000", "27500000", "460000", "500000000"]);
  const stats = (await app.inject({ url: "/api/stats" })).json() as Record<string, unknown>;
  assert.deepEqual([stats.reduces, stats.closes], [2, 1]);
  assert.equal(stats.traderPnl, String(12_500_000 + 15_000_000 + 35_000_000));
  const pool = (await app.inject({ url: "/api/pool/history" })).json() as unknown[];
  assert.equal(pool.length, 4, "partial closes move the pool too");
});
