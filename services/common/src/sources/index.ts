import { SOURCE_KALSHI, SOURCE_MANUAL } from "@solpred/sdk";
import { sourcePaused, type DataRights } from "../data-rights";
import type { Env } from "../env";
import { KalshiAdapter } from "./kalshi";
import { ManualAdapter } from "./manual";
import type { SourceAdapter } from "./types";

export * from "./kalshi";
export * from "./manual";
export * from "./types";

export function createSourceRegistry(env: Env, rights?: DataRights): Map<number, SourceAdapter> {
  const registry = new Map<number, SourceAdapter>();
  if (!sourcePaused(rights, SOURCE_KALSHI)) registry.set(SOURCE_KALSHI, new KalshiAdapter(env.kalshiApiUrl));
  if (env.enableTestSource && !sourcePaused(rights, SOURCE_MANUAL)) registry.set(SOURCE_MANUAL, new ManualAdapter(env.manualMarketsFile));
  return registry;
}
