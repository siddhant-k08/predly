import { writeFileSync } from "node:fs";
import { getEnv } from "@solpred/common";
import {
  createRpc,
  getMarketDecoder,
  getPoolDecoder,
  getPositionDecoder,
  MARKET_DISCRIMINATOR,
  MarketStatus,
  POOL_DISCRIMINATOR,
  POSITION_DISCRIMINATOR,
  type Market,
  type Pool,
  type Position,
} from "@solpred/sdk";
import { getAddressDecoder, type Address } from "@solana/kit";

export type SideTotals = { reserve: bigint; preUpgradeReserve: bigint; positions: number; preUpgrade: number };

export type MarketReconciliation = {
  market: Address;
  sourceId: string;
  phase: string;
  closeTs: number;
  recorded: { total: bigint; yes: bigint; no: bigint; openPositions: number };
  actual: { total: bigint; yes: SideTotals; no: SideTotals; openPositions: number };
  totalMatches: boolean;
  sidesMatch: boolean;
  sideShortfall: { yes: bigint; no: bigint };
};

export type PoolReconciliation = {
  recordedReserved: bigint;
  actualReserved: bigint;
  recordedOpenPositions: number;
  actualOpenPositions: number;
  matches: boolean;
};

const PHASES = ["Active", "ReduceOnly", "Closed", "Settling", "Settled", "Voided"];

export function phaseOf(m: Market, nowSecs: number): string {
  if (m.status === MarketStatus.Active && nowSecs >= Number(m.reduceOnlyTs)) return "ReduceOnly";
  return PHASES[m.status] ?? String(m.status);
}

const emptySide = (): SideTotals => ({ reserve: 0n, preUpgradeReserve: 0n, positions: 0, preUpgrade: 0 });

export function reconcile(
  markets: { address: Address; data: Market }[],
  positions: { address: Address; data: Position }[],
  pool: Pool | null,
  upgradeTs: number,
  nowSecs: number,
): { markets: MarketReconciliation[]; pool: PoolReconciliation | null } {
  const byMarket = new Map<string, { yes: SideTotals; no: SideTotals }>();
  for (const p of positions) {
    const sides = byMarket.get(p.data.market) ?? { yes: emptySide(), no: emptySide() };
    const side = p.data.outcome === 0 ? sides.yes : sides.no;
    const pre = Number(p.data.openedTs) < upgradeTs;
    side.reserve += p.data.maxPayout;
    side.positions++;
    if (pre) {
      side.preUpgradeReserve += p.data.maxPayout;
      side.preUpgrade++;
    }
    byMarket.set(p.data.market, sides);
  }
  const out: MarketReconciliation[] = [];
  for (const m of markets) {
    const sides = byMarket.get(m.address) ?? { yes: emptySide(), no: emptySide() };
    const phase = phaseOf(m.data, nowSecs);
    const live = phase !== "Settled" && phase !== "Voided";
    if (!live && sides.yes.positions + sides.no.positions === 0) continue;
    const [yes, no] = m.data.sideReserved;
    const total = sides.yes.reserve + sides.no.reserve;
    out.push({
      market: m.address,
      sourceId: m.data.sourceId,
      phase,
      closeTs: Number(m.data.closeTs),
      recorded: { total: m.data.reserved, yes: yes!, no: no!, openPositions: m.data.openPositions },
      actual: { total, yes: sides.yes, no: sides.no, openPositions: sides.yes.positions + sides.no.positions },
      totalMatches: m.data.reserved === total && m.data.openPositions === sides.yes.positions + sides.no.positions,
      sidesMatch: yes === sides.yes.reserve && no === sides.no.reserve,
      sideShortfall: { yes: sides.yes.reserve - yes!, no: sides.no.reserve - no! },
    });
  }
  out.sort((a, b) => a.closeTs - b.closeTs || a.sourceId.localeCompare(b.sourceId));
  const actualReserved = positions.reduce((s, p) => s + p.data.maxPayout, 0n);
  return {
    markets: out,
    pool: pool
      ? {
          recordedReserved: pool.reserved,
          actualReserved,
          recordedOpenPositions: Number(pool.openPositions),
          actualOpenPositions: positions.length,
          matches: pool.reserved === actualReserved && Number(pool.openPositions) === positions.length,
        }
      : null,
  };
}

const sameBytes = (data: Uint8Array, d: ArrayLike<number>) => Array.from(d).every((b, i) => data[i] === b);
const usd = (v: bigint) => (Number(v) / 1e6).toFixed(2);

async function lastDeploySlot(rpc: ReturnType<typeof createRpc>, programId: Address): Promise<bigint> {
  const program = await rpc.getAccountInfo(programId, { encoding: "base64", commitment: "confirmed" }).send();
  if (!program.value) throw new Error(`program ${programId} not found`);
  const programData = getAddressDecoder().decode(Buffer.from(program.value.data[0], "base64").subarray(4, 36));
  const pd = await rpc.getAccountInfo(programData, { encoding: "base64", commitment: "confirmed", dataSlice: { offset: 0, length: 12 } }).send();
  if (!pd.value) throw new Error(`program data ${programData} not found`);
  return Buffer.from(pd.value.data[0], "base64").readBigUInt64LE(4);
}

async function main() {
  const env = getEnv();
  const rpc = createRpc(env.rpcUrl);
  const argSlot = process.argv.indexOf("--upgrade-slot");
  const upgradeSlot = argSlot > 0 ? BigInt(process.argv[argSlot + 1]!) : await lastDeploySlot(rpc, env.programId);
  const upgradeTs = Number(await rpc.getBlockTime(upgradeSlot).send());
  const res = (await rpc
    .getProgramAccounts(env.programId, { encoding: "base64", commitment: "confirmed", withContext: true } as never)
    .send()) as unknown as { context: { slot: bigint }; value: readonly { pubkey: Address; account: { data: [string, string] } }[] };
  const slot = res.context.slot;
  const blockTime = Number(await rpc.getBlockTime(slot).send().catch(() => BigInt(Math.floor(Date.now() / 1000))));
  const markets: { address: Address; data: Market }[] = [];
  const positions: { address: Address; data: Position }[] = [];
  let pool: Pool | null = null;
  for (const a of res.value) {
    const data = new Uint8Array(Buffer.from(a.account.data[0], "base64"));
    if (sameBytes(data, MARKET_DISCRIMINATOR)) markets.push({ address: a.pubkey, data: getMarketDecoder().decode(data) });
    else if (sameBytes(data, POSITION_DISCRIMINATOR)) positions.push({ address: a.pubkey, data: getPositionDecoder().decode(data) });
    else if (sameBytes(data, POOL_DISCRIMINATOR)) pool = getPoolDecoder().decode(data);
  }
  const r = reconcile(markets, positions, pool, upgradeTs, blockTime);
  console.log(`snapshot: confirmed slot ${slot} (${new Date(blockTime * 1000).toISOString()}), ${res.value.length} program accounts`);
  console.log(`upgrade: slot ${upgradeSlot} (${new Date(upgradeTs * 1000).toISOString()}); positions opened before it are marked "pre"`);
  if (r.pool)
    console.log(
      `pool: reserved ${usd(r.pool.recordedReserved)} recorded vs ${usd(r.pool.actualReserved)} in ${r.pool.actualOpenPositions} positions (${r.pool.recordedOpenPositions} recorded): ${r.pool.matches ? "match" : "MISMATCH"}`,
    );
  for (const m of r.markets) {
    const side = (name: string, rec: bigint, s: SideTotals) =>
      `${name} ${usd(rec)} recorded / ${usd(s.reserve)} in ${s.positions} positions${s.preUpgrade ? ` (${s.preUpgrade} pre, ${usd(s.preUpgradeReserve)})` : ""}`;
    const verdict = !m.totalMatches ? "TOTAL MISMATCH" : m.sidesMatch ? "match" : `sides short by YES ${usd(m.sideShortfall.yes)}, NO ${usd(m.sideShortfall.no)}`;
    console.log(
      `${m.sourceId.padEnd(30)} ${m.phase.padEnd(10)} total ${usd(m.recorded.total)} / ${usd(m.actual.total)} | ${side("YES", m.recorded.yes, m.actual.yes)} | ${side("NO", m.recorded.no, m.actual.no)} | ${verdict}`,
    );
  }
  const out = process.argv.indexOf("--json");
  if (out > 0)
    writeFileSync(
      process.argv[out + 1]!,
      JSON.stringify({ slot, blockTime, upgradeSlot, upgradeTs, ...r }, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2),
    );
  const totalsOk = r.markets.every((m) => m.totalMatches) && (r.pool?.matches ?? true);
  if (!totalsOk) process.exitCode = 1;
}

if (process.argv[1]?.endsWith("reconcile-reserves.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
