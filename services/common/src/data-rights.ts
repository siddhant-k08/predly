import { SOURCE_NAMES } from "@solpred/sdk";

export const DATA_RIGHTS_REASON =
  "Prices and trading are paused while we confirm our rights to use the source exchange's market data for public display, pricing and settlement. Open positions and their history stay on-chain and visible.";

export const PAUSED_BY_DEFAULT: readonly string[] = ["Kalshi"];

export type DataRights = { paused: ReadonlySet<number>; sources: string[]; reason: string };

export function dataRightsFrom(env: Record<string, string | undefined> = process.env): DataRights {
  const raw = env.DATA_RIGHTS_PAUSED;
  const value = raw?.trim() ?? "";
  const names = value === "" ? PAUSED_BY_DEFAULT : value.toLowerCase() === "none" ? [] : value.split(",").map((s) => s.trim()).filter(Boolean);
  const byName = new Map(Object.entries(SOURCE_NAMES).map(([id, name]) => [name.toLowerCase(), Number(id)]));
  const paused = new Set<number>();
  const sources: string[] = [];
  for (const name of names) {
    const id = byName.get(name.toLowerCase());
    if (id === undefined) throw new Error(`DATA_RIGHTS_PAUSED: unknown source "${name}" (known: ${[...byName.keys()].join(", ")}, or "none")`);
    if (paused.has(id)) continue;
    paused.add(id);
    sources.push(SOURCE_NAMES[id]!);
  }
  return { paused, sources, reason: env.DATA_RIGHTS_REASON?.trim() || DATA_RIGHTS_REASON };
}

export function sourcePaused(rights: DataRights | undefined, source: number): boolean {
  return rights?.paused.has(source) ?? false;
}

export function assertSourceAllowed(rights: DataRights, source: number, what: string): void {
  if (sourcePaused(rights, source)) throw new Error(`${what} reads ${SOURCE_NAMES[source] ?? "source"} data, which is paused: ${rights.reason}`);
}

export function dataRightsJson(rights: DataRights) {
  return { paused: rights.sources.length > 0, sources: rights.sources, reason: rights.sources.length > 0 ? rights.reason : null };
}
