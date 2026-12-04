import type { Config, RiskTier } from "./generated";

export const RISK_TIERS = 3;
const UNCAPPED = 2n ** 64n - 1n;

type TierSource = Pick<
  Config,
  | "maxLeverageBps"
  | "entryMarginBps"
  | "marginSteps"
  | "maintMarginBps"
  | "marketCapBps"
  | "sideCapBps"
  | "liqFloorEntryBps"
  | "liqTargetBps"
  | "liqPenaltyBps"
> & { tiers?: readonly RiskTier[] };

export function riskFor(cfg: TierSource, tier: number): RiskTier {
  if (tier === 0) {
    return {
      maxLeverageBps: cfg.maxLeverageBps,
      entryMarginBps: cfg.entryMarginBps,
      marginSteps: cfg.marginSteps,
      maintMarginBps: cfg.maintMarginBps,
      marketCapBps: cfg.marketCapBps,
      sideCapBps: cfg.sideCapBps,
      liqFloorEntryBps: cfg.liqFloorEntryBps,
      liqTargetBps: cfg.liqTargetBps,
      liqPenaltyBps: cfg.liqPenaltyBps,
      insuranceCap: UNCAPPED,
    };
  }
  const t = cfg.tiers?.[tier - 1];
  if (!t || t.maxLeverageBps === 0) throw new Error(`risk tier ${tier} is not set`);
  return t;
}

export function withRisk<T extends TierSource>(cfg: T, tier: number): T {
  const { insuranceCap: _, ...risk } = riskFor(cfg, tier);
  return { ...cfg, ...risk };
}

export function tiersSet(cfg: { tiers?: readonly RiskTier[] }): number[] {
  return (cfg.tiers ?? []).flatMap((t, i) => (t.maxLeverageBps > 0 ? [i + 1] : []));
}
