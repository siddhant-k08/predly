import { SOURCE_KALSHI, SOURCE_MANUAL } from "@solpred/sdk";
import type { Env } from "../env";
import { KalshiAdapter } from "./kalshi";
import { ManualAdapter } from "./manual";
import type { SourceAdapter } from "./types";

export * from "./kalshi";
export * from "./manual";
export * from "./types";

export function createSourceRegistry(env: Env): Map<number, SourceAdapter> {
  const registry = new Map<number, SourceAdapter>([[SOURCE_KALSHI, new KalshiAdapter(env.kalshiApiUrl)]]);
  if (env.enableTestSource) registry.set(SOURCE_MANUAL, new ManualAdapter(env.manualMarketsFile));
  return registry;
}
