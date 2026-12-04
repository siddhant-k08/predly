import { getEnv, loadKeypairSigner } from "@solpred/common";
import { buildPartiallySigned, createRpc, getSetConfigInstruction, loadProtocol, sendAndConfirm, type ConfigParamsArgs } from "@solpred/sdk";

const env = getEnv();
const rpc = createRpc(env.rpcUrl);

const FIELDS = [
  "operator", "priceSigner", "maxLeverageBps", "entryMarginBps", "marginSteps", "oiMarginStartBps", "oiMarginAddonBps",
  "maintMarginBps", "openFeeBps", "profitFeeBps", "protocolShareBps", "holdingFeeBpsPerDay", "marketCapBps", "maxPriceAgeSecs",
  "settleWindowSecs", "closingWindowSecs", "liqFloor", "liqFloorEntryBps", "liqTargetBps", "liqPenaltyBps", "liqMinRemainingBps",
  "liqMinPartialValue", "liqPartial", "insuranceFeeBps", "insurancePenaltyBps", "minMargin", "faucetDailyLimit", "sideCapBps",
  "minHoldSecs", "minOpenPrice", "maxOpenPrice",
] as const satisfies readonly (keyof ConfigParamsArgs)[];

const OPTIONS: Record<string, { field: (typeof FIELDS)[number]; parse: (v: string) => number }> = {
  "side-cap-bps": { field: "sideCapBps", parse: (v) => Number(v) },
  "min-hold-secs": { field: "minHoldSecs", parse: (v) => Number(v) },
  "min-open-price": { field: "minOpenPrice", parse: (v) => Math.round(Number(v) * 1_000_000) },
  "max-open-price": { field: "maxOpenPrice", parse: (v) => Math.round(Number(v) * 1_000_000) },
};

const show = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));

async function main() {
  const p = await loadProtocol(rpc, env.programId);
  if (p.configOutdated) throw new Error("the config still has the old layout: run upgrade-config first");
  const current = p.configData as unknown as Record<string, unknown>;
  const params = Object.fromEntries(FIELDS.map((f) => [f, current[f]])) as unknown as ConfigParamsArgs;
  for (const [name, o] of Object.entries(OPTIONS)) {
    const i = process.argv.indexOf(`--${name}`);
    if (i < 0) continue;
    const value = o.parse(process.argv[i + 1] ?? "");
    if (!Number.isInteger(value) || value < 0) throw new Error(`--${name} needs a non-negative value`);
    (params as unknown as Record<string, unknown>)[o.field] = value;
  }
  const changed = FIELDS.filter((f) => show(params[f]) !== show(current[f]));
  if (changed.length === 0) {
    console.log("nothing to change");
    return;
  }
  for (const f of changed) console.log(`${f}: ${show(current[f])} -> ${show(params[f])}`);
  if (!process.argv.includes("--yes")) {
    console.log("dry run: add --yes to send");
    return;
  }
  const admin = await loadKeypairSigner(env.adminKeypair);
  const ix = getSetConfigInstruction({ admin, config: p.config, treasury: p.treasury, params }, { programAddress: p.programAddress });
  const { transaction, lastValidBlockHeight } = await buildPartiallySigned(rpc, admin, [ix]);
  const signature = await sendAndConfirm(rpc, transaction, { lastValidBlockHeight });
  const after = (await loadProtocol(rpc, env.programId)).configData as unknown as Record<string, unknown>;
  const wrong = FIELDS.filter((f) => show(after[f]) !== show(params[f]));
  const moved = FIELDS.filter((f) => show(after[f]) !== show(current[f]));
  if (wrong.length) throw new Error(`after ${signature}, these fields do not hold the sent values: ${wrong.join(", ")}`);
  console.log(`set in ${signature}; changed exactly: ${moved.join(", ")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
