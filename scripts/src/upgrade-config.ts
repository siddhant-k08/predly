import { getEnv, loadKeypairSigner } from "@solpred/common";
import {
  buildPartiallySigned,
  createRpc,
  fetchOldLayoutMarkets,
  fetchOldLayoutPositions,
  loadProtocol,
  poolLayoutCurrent,
  resizeConfigIx,
  resizePoolIx,
  sendAndConfirm,
  upgradeMarketIx,
  upgradePositionIx,
} from "@solpred/sdk";
import type { Instruction } from "@solana/kit";

const env = getEnv();
const rpc = createRpc(env.rpcUrl);
const POSITIONS_PER_TX = 8;
const MARKETS_PER_TX = 8;

async function main() {
  const p = await loadProtocol(rpc, env.programId);
  const admin = await loadKeypairSigner(env.adminKeypair);
  const send = async (ixs: Instruction[]) => {
    const { transaction, lastValidBlockHeight } = await buildPartiallySigned(rpc, admin, ixs);
    return sendAndConfirm(rpc, transaction, { lastValidBlockHeight });
  };
  const accounts: Instruction[] = [];
  if (p.configOutdated) accounts.push(await resizeConfigIx(p, { admin }));
  if (!(await poolLayoutCurrent(rpc, p.pool))) accounts.push(await resizePoolIx(p, { admin }));
  if (accounts.length) console.log(`config and pool resized in ${await send(accounts)}`);
  const old = await fetchOldLayoutPositions(rpc, env.programId);
  for (let i = 0; i < old.length; i += POSITIONS_PER_TX) {
    const chunk = old.slice(i, i + POSITIONS_PER_TX);
    const signature = await send(chunk.map((position) => upgradePositionIx(p, { payer: admin, position })));
    console.log(`${chunk.length} position${chunk.length === 1 ? "" : "s"} brought to the current layout in ${signature}`);
  }
  const oldMarkets = await fetchOldLayoutMarkets(rpc, env.programId);
  for (let i = 0; i < oldMarkets.length; i += MARKETS_PER_TX) {
    const chunk = oldMarkets.slice(i, i + MARKETS_PER_TX);
    const signature = await send(chunk.map((market) => upgradeMarketIx(p, { payer: admin, market })));
    console.log(`${chunk.length} market${chunk.length === 1 ? "" : "s"} brought to the current layout in ${signature}`);
  }
  const after = await loadProtocol(rpc, env.programId);
  const left = await fetchOldLayoutPositions(rpc, env.programId);
  const marketsLeft = await fetchOldLayoutMarkets(rpc, env.programId);
  const poolOk = await poolLayoutCurrent(rpc, after.pool);
  if (after.configOutdated || !poolOk || left.length || marketsLeft.length) {
    throw new Error(`still in the old layout: config ${after.configOutdated}, pool ${!poolOk}, positions ${left.length}, markets ${marketsLeft.length}`);
  }
  if (!accounts.length && !old.length && !oldMarkets.length) console.log("config, pool, positions and markets already have the current layout; nothing to do");
  console.log(`current layout: config, pool, ${old.length} upgraded position${old.length === 1 ? "" : "s"} and ${oldMarkets.length} upgraded market${oldMarkets.length === 1 ? "" : "s"}; side cap ${after.configData.sideCapBps} bps, minimum hold ${after.configData.minHoldSecs} s`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
