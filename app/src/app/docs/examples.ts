import raw from "./examples.json";

export type Ev = { name: string; signature: string; slot: number; time: number; data: Record<string, string | number | boolean> };
export type Source = { ticker: string; title: string; yes: string; url: string; closeTs: number; reduceOnlyTs: number; resolvedTs: number };
type Case = { position?: string; market?: string; owner: string; source?: Source; events: Ev[] };
export type CaseName = keyof typeof raw;

const cases = raw as unknown as Record<CaseName, Case>;

export const example = (name: CaseName) => cases[name];

export function event(name: CaseName, eventName: string, nth = 0): Ev {
  const e = cases[name].events.filter((x) => x.name === eventName)[nth];
  if (!e) throw new Error(`examples.json has no ${eventName} #${nth} for ${name}`);
  return e;
}

export const side = (e: Ev) => (field(e, "outcome") === "0" ? "YES" : "NO");
export const otherSide = (e: Ev) => (side(e) === "YES" ? "NO" : "YES");

export function marketLink(name: CaseName): string {
  const src = cases[name].source;
  if (!src) throw new Error(`examples.json has no source for ${name}`);
  return `[${src.title}](${src.url})`;
}

export function field(e: Ev, key: string): string {
  const v = e.data[key];
  if (v === undefined) throw new Error(`${e.name} ${e.signature} has no ${key}`);
  return String(v);
}

export const PARAMS_THEN = {
  openFeeBps: 10,
  holdingFeeBpsPerDay: 5,
  profitFeeBps: 1000,
  protocolShareBps: 3000,
  maintMarginBps: 2000,
  liqFloor: 0,
  liqFloorEntryBps: 1500,
  liqTargetBps: 4000,
  liqPenaltyBps: 2500,
};
