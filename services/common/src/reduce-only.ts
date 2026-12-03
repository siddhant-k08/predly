import { seriesOf } from "./sources/kalshi";

export const SHORT_LEAD_SERIES: readonly string[] = ["KXBTCD", "KXETHD", "KXSOLD"];

export type ReduceOnlyLeads = { reduceOnlyShortSecs: number; reduceOnlyLongSecs: number };

export function reduceOnlyLeadSecs(sourceId: string, leads: ReduceOnlyLeads): number {
  return SHORT_LEAD_SERIES.includes(seriesOf(sourceId).toUpperCase()) ? leads.reduceOnlyShortSecs : leads.reduceOnlyLongSecs;
}

export function marketTimes(sourceId: string, closeTime: number, leads: ReduceOnlyLeads): { closeTs: bigint; reduceOnlyTs: bigint } {
  return { closeTs: BigInt(closeTime), reduceOnlyTs: BigInt(closeTime - reduceOnlyLeadSecs(sourceId, leads)) };
}
