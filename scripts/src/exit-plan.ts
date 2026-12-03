import { writeFileSync } from "node:fs";
import { dataRightsFrom, getEnv, loadKeypairSigner, sourcePaused } from "@solpred/common";
import {
  buildPartiallySigned,
  createRpc,
  fetchAllMarkets,
  fetchPositions,
  loadPool,
  loadProtocol,
  marketPhase,
  phaseName,
  pushSnapshotIx,
  resolveMarketIx,
  resultSnapshot,
  sendAndConfirm,
  SOURCE_NAMES,
  SourcePhase,
  type Market,
  type Position,
} from "@solpred/sdk";
import type { Address } from "@solana/kit";

export type AffectedPosition = {
  position: string;
  owner: string;
  market: string;
  sourceId: string;
  phase: string;
  closeTs: number;
  outcome: "YES" | "NO";
  shares: bigint;
  entryPrice: bigint;
  margin: bigint;
  paidIn: bigint;
  leverageBps: number;
  openedTs: number;
  voidRefund: bigint;
};

export function voidRefund(p: Pick<Position, "margin" | "openFee" | "holdingFeePaid" | "maxPayout">, lpAssets: bigint, reserved: bigint): bigint {
  const refundable = lpAssets - reserved + p.maxPayout;
  const fees = p.openFee + p.holdingFeePaid;
  return p.margin + (fees < refundable ? fees : refundable);
}

export function affectedPositions(
  markets: { address: string; data: Market }[],
  positions: { address: string; data: Position }[],
  paused: (source: number) => boolean,
  pool: { lpAssets: bigint; reserved: bigint },
  nowSecs: number,
): AffectedPosition[] {
  const byAddress = new Map(markets.map((m) => [m.address, m]));
  const out: AffectedPosition[] = [];
  for (const p of positions) {
    const m = byAddress.get(p.data.market);
    if (!m || !paused(m.data.source)) continue;
    out.push({
      position: p.address,
      owner: p.data.owner,
      market: m.address,
      sourceId: m.data.sourceId,
      phase: phaseName(marketPhase(m.data, nowSecs)),
      closeTs: Number(m.data.closeTs),
      outcome: p.data.outcome === 0 ? "YES" : "NO",
      shares: p.data.shares,
      entryPrice: p.data.entryPrice,
      margin: p.data.margin,
      paidIn: p.data.margin + p.data.openFee + p.data.holdingFeePaid,
      leverageBps: p.data.leverageBps,
      openedTs: Number(p.data.openedTs),
      voidRefund: voidRefund(p.data, pool.lpAssets, pool.reserved),
    });
  }
  return out.sort((a, b) => a.closeTs - b.closeTs || a.sourceId.localeCompare(b.sourceId) || a.openedTs - b.openedTs);
}

const units = (v: bigint) => (Number(v) / 1e6).toFixed(2);
const cents = (v: bigint) => `${(Number(v) / 1e4).toFixed(1)}c`;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const env = getEnv();
  const rpc = createRpc(env.rpcUrl);
  const rights = dataRightsFrom();
  const protocol = await loadProtocol(rpc, env.programId);
  const [markets, positions, pool] = await Promise.all([
    fetchAllMarkets(rpc, env.programId),
    fetchPositions(rpc, {}, env.programId),
    loadPool(rpc, env.programId),
  ]);
  const now = Math.floor(Date.now() / 1000);
  const affected = affectedPositions(markets, positions, (s) => sourcePaused(rights, s), pool, now);
  console.log(`paused sources: ${rights.sources.join(", ") || "none"}; ${affected.length} open positions affected`);
  for (const a of affected) {
    console.log(
      `${a.sourceId.padEnd(30)} ${a.phase.padEnd(10)} closes ${new Date(a.closeTs * 1000).toISOString()} | ${a.outcome} ${(a.leverageBps / 10_000).toFixed(1)}x entry ${cents(a.entryPrice)} | paid in ${units(a.paidIn)}, margin ${units(a.margin)} | void refunds ${units(a.voidRefund)} | opened ${new Date(a.openedTs * 1000).toISOString()} | ${a.owner} ${a.position}`,
    );
  }
  const total = affected.reduce((s, a) => s + a.voidRefund, 0n);
  const paidIn = affected.reduce((s, a) => s + a.paidIn, 0n);
  console.log(`totals: paid in ${units(paidIn)}, void refunds ${units(total)} across ${new Set(affected.map((a) => a.market)).size} markets`);
  const out = arg("json");
  if (out) writeFileSync(out, JSON.stringify({ at: now, sources: rights.sources, affected }, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));

  const voidList = arg("void");
  if (!voidList) return;
  const targets = voidList.split(",").map((s) => s.trim()).filter(Boolean);
  for (const t of targets) {
    const m = markets.find((x) => x.address === t);
    if (!m) throw new Error(`unknown market ${t}`);
    if (!sourcePaused(rights, m.data.source)) throw new Error(`${m.data.sourceId} is not on a paused source (${SOURCE_NAMES[m.data.source]})`);
  }
  if (!process.argv.includes("--yes")) {
    console.log(`dry run: would void ${targets.length} market${targets.length === 1 ? "" : "s"}; add --yes to send`);
    return;
  }
  const operator = await loadKeypairSigner(env.operatorKeypair);
  for (const t of targets) {
    const market = t as Address;
    const { mark } = resultSnapshot(SourcePhase.Voided);
    const ixs = [
      await pushSnapshotIx(protocol, { operator, market, mark, index: mark, priceTs: BigInt(Math.floor(Date.now() / 1000)), phase: SourcePhase.Voided }),
      await resolveMarketIx(protocol, { operator, market }),
    ];
    const { transaction, lastValidBlockHeight } = await buildPartiallySigned(rpc, operator, ixs);
    const signature = await sendAndConfirm(rpc, transaction, { lastValidBlockHeight });
    console.log(`voided ${t} in ${signature}; the relayer refunds its positions`);
  }
}

if (process.argv[1]?.endsWith("exit-plan.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
