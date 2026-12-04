import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Instruction, KeyPairSigner, TransactionSigner } from "@solana/kit";
import { getEnv, loadKeypairSigner, REPO_ROOT } from "@solpred/common";
import { buildPartiallySigned, createRpc, sendAndConfirm, toTransactionError, type SolanaRpc } from "@solpred/sdk";

export type Deployment = {
  programId: string;
  usdcMint: string;
  admin: string;
  operator: string;
  treasury: string;
  createdAt: string;
};

const DEPLOYMENT_FILE = path.join(REPO_ROOT, "data/deployment.json");

export function readDeployments(): Record<string, Deployment> {
  return existsSync(DEPLOYMENT_FILE) ? (JSON.parse(readFileSync(DEPLOYMENT_FILE, "utf8")) as Record<string, Deployment>) : {};
}

export function saveDeployment(cluster: string, d: Deployment) {
  const all = readDeployments();
  all[cluster] = d;
  mkdirSync(path.dirname(DEPLOYMENT_FILE), { recursive: true });
  writeFileSync(DEPLOYMENT_FILE, `${JSON.stringify(all, null, 2)}\n`);
}

export async function context() {
  const env = getEnv();
  const rpc = createRpc(env.rpcUrl, {}, { maxPerSecond: env.rpcMaxRps });
  const operator = await loadKeypairSigner(env.operatorKeypair);
  const admin = existsSync(env.adminKeypair) ? await loadKeypairSigner(env.adminKeypair) : null;
  return {
    env,
    rpc,
    operator,
    get admin(): KeyPairSigner {
      if (!admin) throw new Error(`This script needs the admin key: ${env.adminKeypair} not found`);
      return admin;
    },
  };
}

export async function send(
  rpc: SolanaRpc,
  feePayer: TransactionSigner,
  instructions: Instruction[],
  label: string,
): Promise<string> {
  const { transaction, lastValidBlockHeight } = await buildPartiallySigned(rpc, feePayer, instructions);
  try {
    const sig = await sendAndConfirm(rpc, transaction, { lastValidBlockHeight });
    console.log(`  ✓ ${label}  ${sig}`);
    return sig;
  } catch (e) {
    const err = toTransactionError(e);
    console.error(`  ✗ ${label}: ${err.message}`);
    if (err.logs) console.error(err.logs.slice(-15).join("\n"));
    throw err;
  }
}

export async function solBalance(rpc: SolanaRpc, who: KeyPairSigner | { address: string }): Promise<number> {
  const { value } = await rpc.getBalance(who.address as never, { commitment: "confirmed" }).send();
  return Number(value) / 1e9;
}

export function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1] && !process.argv[i + 1]!.startsWith("--")) return process.argv[i + 1];
  return fallback;
}

export function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}
