import { getEnv, loadKeypairSigner } from "@solpred/common";
import { buildPartiallySigned, createRpc, loadProtocol, resizeConfigIx, sendAndConfirm } from "@solpred/sdk";

const env = getEnv();
const rpc = createRpc(env.rpcUrl);

async function main() {
  const before = await loadProtocol(rpc, env.programId);
  if (!before.configLegacy) {
    console.log("the config already has the current layout; nothing to do");
    return;
  }
  const admin = await loadKeypairSigner(env.adminKeypair);
  const { transaction, lastValidBlockHeight } = await buildPartiallySigned(rpc, admin, [await resizeConfigIx(before, { admin })]);
  const signature = await sendAndConfirm(rpc, transaction, { lastValidBlockHeight });
  const after = await loadProtocol(rpc, env.programId);
  console.log(`config resized in ${signature}: current layout ${!after.configLegacy}, side cap ${after.configData.sideCapBps} bps, minimum hold ${after.configData.minHoldSecs} s`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
