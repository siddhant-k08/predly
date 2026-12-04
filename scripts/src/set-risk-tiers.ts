import { readFileSync } from "node:fs";
import { getEnv, loadKeypairSigner } from "@solpred/common";
import { buildPartiallySigned, createRpc, loadProtocol, RISK_TIERS, sendAndConfirm, setRiskTierIx, type RiskTierArgs } from "@solpred/sdk";

const env = getEnv();
const rpc = createRpc(env.rpcUrl);
const show = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));

function readTiers(file: string): Map<number, RiskTierArgs> {
  const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, Omit<RiskTierArgs, "insuranceCap"> & { insuranceCap: string | number }>;
  const out = new Map<number, RiskTierArgs>();
  for (const [key, t] of Object.entries(raw)) {
    const index = Number(key);
    if (!Number.isInteger(index) || index < 1 || index > RISK_TIERS) throw new Error(`tier ${key}: use 1 to ${RISK_TIERS}`);
    out.set(index, { ...t, insuranceCap: BigInt(t.insuranceCap) });
  }
  return out;
}

async function main() {
  const i = process.argv.indexOf("--file");
  const file = i >= 0 ? process.argv[i + 1] : undefined;
  if (!file) throw new Error("usage: set-risk-tiers --file <tiers.json> [--yes]");
  const p = await loadProtocol(rpc, env.programId);
  if (p.configOutdated) throw new Error("the config still has the old layout: run upgrade-config first");
  const wanted = readTiers(file);
  const changed = [...wanted].filter(([index, t]) => show(p.configData.tiers[index - 1]) !== show(t));
  if (changed.length === 0) {
    console.log("nothing to change");
    return;
  }
  for (const [index, t] of changed) console.log(`tier ${index}: ${show(p.configData.tiers[index - 1])} -> ${show(t)}`);
  if (!process.argv.includes("--yes")) {
    console.log("dry run: add --yes to send");
    return;
  }
  const admin = await loadKeypairSigner(env.adminKeypair);
  const ixs = changed.map(([index, tier]) => setRiskTierIx(p, { admin, index, tier }));
  const { transaction, lastValidBlockHeight } = await buildPartiallySigned(rpc, admin, ixs);
  const signature = await sendAndConfirm(rpc, transaction, { lastValidBlockHeight });
  const after = (await loadProtocol(rpc, env.programId)).configData.tiers;
  const wrong = changed.filter(([index, t]) => show(after[index - 1]) !== show(t));
  if (wrong.length) throw new Error(`after ${signature}, tiers ${wrong.map(([i]) => i).join(", ")} do not hold the sent values`);
  console.log(`set in ${signature}: tiers ${changed.map(([i]) => i).join(", ")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
