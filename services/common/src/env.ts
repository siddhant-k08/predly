import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { address, type Address } from "@solana/kit";
import { VAULT_PROGRAM_ADDRESS } from "@solpred/sdk";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

let loaded = false;
function loadDotEnv() {
  if (loaded) return;
  loaded = true;
  const file = path.join(REPO_ROOT, ".env");
  if (existsSync(file)) process.loadEnvFile(file);
}

export function expandHome(p: string): string {
  if (p.trimStart().startsWith("[")) return p;
  return p.startsWith("~") ? path.join(homedir(), p.slice(1)) : path.resolve(REPO_ROOT, p);
}

function str(name: string, fallback: string): string {
  loadDotEnv();
  const v = process.env[name];
  return v === undefined || v === "" ? fallback : v;
}

function num(name: string, fallback: number): number {
  const raw = str(name, String(fallback));
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number, got "${raw}"`);
  return n;
}

export type Cluster = "localnet" | "devnet";

export type Env = {
  cluster: Cluster;
  rpcUrl: string;
  publicRpcUrl: string;
  rpcMaxRps: number;
  programId: Address;
  operatorKeypair: string;
  sponsorKeypair: string;
  priceSignerKeypair: string;
  adminKeypair: string;
  priceServiceUrl: string;
  pricePort: number;
  indexerUrl: string;
  indexerPort: number;
  databaseUrl: string;
  enableTestSource: boolean;
  manualMarketsFile: string;
  kalshiApiUrl: string;
  autoListSeries: string;
  reduceOnlyShortSecs: number;
  reduceOnlyLongSecs: number;
  markNotionalUsd: number;
  maxSpread: number;
  minOpenPrice: number;
  maxOpenPrice: number;
  maxMarkDiscount: number;
  markSmoothingSamples: number;
  maxMarkMove: number;
  pollIntervalMs: number;
  quoteTtlSecs: number;
  slippageBps: number;
  liquidationConfirmTicks: number;
};

export const DEFAULT_AUTO_LIST_SERIES = [
  "KXBTCD:2", "KXETHD:1", "KXSOLD:1",
  "KXBTCMINMON:1", "KXBTCMAXMON:1", "KXETHMINMON:1",
  "KXCPIYOY:1",
  "KXAAAGASM:1",
].join(",");

let cached: Env | undefined;

export function getEnv(): Env {
  if (cached) return cached;
  const cluster = str("CLUSTER", "localnet") as Cluster;
  const defaultRpc = cluster === "devnet" ? "https://api.devnet.solana.com" : "http://127.0.0.1:8899";
  const operatorKeypair = expandHome(str("OPERATOR_KEYPAIR", "keys/operator.json"));
  cached = {
    cluster,
    rpcUrl: str("RPC_URL", defaultRpc),
    publicRpcUrl: str("PUBLIC_RPC_URL", defaultRpc),
    rpcMaxRps: num("RPC_MAX_RPS", 10),
    programId: address(str("PROGRAM_ID", VAULT_PROGRAM_ADDRESS)),
    operatorKeypair,
    sponsorKeypair: expandHome(str("SPONSOR_KEYPAIR", "keys/sponsor.json")),
    priceSignerKeypair: expandHome(str("PRICE_SIGNER_KEYPAIR", "keys/price-signer.json")),
    adminKeypair: expandHome(str("ADMIN_KEYPAIR", "~/.config/solana/id.json")),
    priceServiceUrl: str("PRICE_SERVICE_URL", "http://127.0.0.1:8787"),
    pricePort: num("PRICE_PORT", 8787),
    indexerUrl: str("INDEXER_URL", "http://127.0.0.1:8788"),
    indexerPort: num("INDEXER_PORT", 8788),
    databaseUrl: str("DATABASE_URL", "postgres://solpred:solpred@127.0.0.1:5433/solpred"),
    enableTestSource: str("ENABLE_TEST_SOURCE", "0") === "1",
    manualMarketsFile: expandHome(str("MANUAL_MARKETS_FILE", "data/test-markets.json")),
    kalshiApiUrl: str("KALSHI_API_URL", "https://api.elections.kalshi.com/trade-api/v2"),
    autoListSeries: str("AUTO_LIST_SERIES", DEFAULT_AUTO_LIST_SERIES),
    reduceOnlyShortSecs: num("REDUCE_ONLY_SHORT_SECS", num("CLOSE_BUFFER_SECS", 300)),
    reduceOnlyLongSecs: num("REDUCE_ONLY_LONG_SECS", 86_400),
    markNotionalUsd: num("MARK_NOTIONAL_USD", 500),
    maxSpread: num("MAX_SPREAD", 0.04),
    minOpenPrice: num("MIN_OPEN_PRICE", 0.02),
    maxOpenPrice: num("MAX_OPEN_PRICE", 0.98),
    maxMarkDiscount: num("MAX_MARK_DISCOUNT", 0.03),
    markSmoothingSamples: num("MARK_SMOOTHING_SAMPLES", 3),
    maxMarkMove: num("MAX_MARK_MOVE", 0.05),
    pollIntervalMs: num("POLL_INTERVAL_MS", 3_000),
    quoteTtlSecs: num("QUOTE_TTL_SECS", 20),
    slippageBps: num("SLIPPAGE_BPS", 100),
    liquidationConfirmTicks: num("LIQUIDATION_CONFIRM_TICKS", 2),
  };
  return cached;
}
