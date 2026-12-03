import { SOURCE_NAMES } from "@solpred/sdk";
import { phaseLabel } from "./phase";
import type { MarketDto } from "./types";

export type Side = "yes" | "no";
export const SIDES: readonly Side[] = ["yes", "no"];
export const GREY_AFTER_CHECKS = 2;

export type Fails = ReadonlyMap<string, number>;
export type SideState = { open: boolean; reason: string | null };

const keyOf = (m: MarketDto, side: Side) => `${m.address}:${side}`;

export function marketReason(m: MarketDto, now: number): string | null {
  if (m.paused && (m.status === "Active" || m.status === "ReduceOnly")) return "Trading paused";
  if (m.status !== "Active") return phaseLabel(m.status);
  if (Number(m.reduceOnlyTs) <= now) return "Reduce-only";
  if (m.stale) return "Price delayed";
  return null;
}

export function formatReason(m: MarketDto, raw: string | null | undefined): string {
  const r = raw ?? "";
  const depth = /\$([\d,]+) of bids, needs \$([\d,]+)/.exec(r);
  if (depth) return `Thin ${SOURCE_NAMES[m.source] ?? "source"} book: $${depth[1]} of bids, needs $${depth[2]}`;
  const spread = /spread ([\d.]+)c > ([\d.]+)c/.exec(r);
  if (spread) return `Spread ${Math.round(Number(spread[1]))}¢, max ${Math.round(Number(spread[2]))}¢`;
  const text = r.replace(/(\d+(?:\.\d+)?)c\b/g, "$1¢");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Waiting for a price";
}

export function sideReason(m: MarketDto, side: Side, now: number): string | null {
  const market = marketReason(m, now);
  if (market) return market;
  const mark = m[side];
  return mark?.openable ? null : formatReason(m, mark?.reason);
}

export function nextFails(prev: Fails | null, markets: MarketDto[], now: number): Map<string, number> {
  const next = new Map<string, number>();
  for (const m of markets) {
    for (const side of SIDES) {
      const key = keyOf(m, side);
      const failing = sideReason(m, side, now) !== null;
      const before = prev?.get(key);
      next.set(key, !failing ? 0 : before === undefined ? GREY_AFTER_CHECKS : before + 1);
    }
  }
  return next;
}

export function steadySide(fails: Fails, m: MarketDto, side: Side, now: number): SideState {
  const reason = sideReason(m, side, now);
  const count = fails.get(keyOf(m, side));
  const open = count === undefined ? reason === null : count < GREY_AFTER_CHECKS;
  return { open, reason: open ? null : (reason ?? "Waiting for a price") };
}

export function closedNote(yes: SideState, no: SideState): string | null {
  if (!yes.open && !no.open) return yes.reason === no.reason ? yes.reason : `YES: ${yes.reason} · NO: ${no.reason}`;
  if (!yes.open) return `YES: ${yes.reason}`;
  if (!no.open) return `NO: ${no.reason}`;
  return null;
}
