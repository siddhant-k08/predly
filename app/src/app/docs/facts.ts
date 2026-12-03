import { explorerAddress, explorerTx } from "@/lib/api";
import snapshot from "./config-snapshot.json";

export type DocsConfig = typeof snapshot;
export type Params = DocsConfig["params"];
export type Facts = { cfg: DocsConfig; live: boolean; at: number; backend?: "current" | "older" };

export const SNAPSHOT_AT = 1796334909;
export const SNAPSHOT: Facts = { cfg: snapshot, live: false, at: SNAPSHOT_AT };

function sameShape(want: unknown, got: unknown): boolean {
  if (Array.isArray(want)) return Array.isArray(got);
  if (want !== null && typeof want === "object") {
    if (got === null || typeof got !== "object") return false;
    return Object.entries(want).every(([k, v]) => sameShape(v, (got as Record<string, unknown>)[k]));
  }
  return typeof want === typeof got;
}

export function asFacts(body: unknown, at: number): Facts | null {
  return sameShape(snapshot, body) ? { cfg: body as DocsConfig, live: true, at } : null;
}

const trim = (s: string) => (s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s);

export const pct = (bps: number) => `${trim((bps / 100).toFixed(2))}%`;
export const lev = (bps: number) => `${trim((Math.floor(bps / 100) / 100).toFixed(2))}×`;
export const levAt = (marginBps: number) => lev(Math.floor(100_000_000 / marginBps));
export const cents = (micro: number | string | bigint) => `${trim((Number(micro) / 10_000).toFixed(4))}¢`;

export function dur(secs: number): string {
  if (secs >= 3600 && secs % 3600 === 0) return `${secs / 3600} h`;
  if (secs >= 60 && secs % 60 === 0) return `${secs / 60} min`;
  return `${secs} s`;
}

function grouped(units: bigint, digits: number): string {
  const neg = units < 0n;
  const v = neg ? -units : units;
  const whole = (v / 1_000_000n).toLocaleString("en-US");
  const frac = (v % 1_000_000n).toString().padStart(6, "0").slice(0, digits);
  return `${neg ? "−" : ""}${whole}${digits ? `.${frac}` : ""}`;
}

export const usdc = (units: number | string | bigint) => trim(grouped(BigInt(units), 6));
export const exact = (units: number | string | bigint) => grouped(BigInt(units), 6);
export const signedExact = (units: number | string | bigint) => (BigInt(units) > 0n ? "+" : "") + exact(units);

export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
export const txLink = (sig: string) => `[${sig.slice(0, 8)}…](${explorerTx(sig)})`;
export const addrLink = (a: string, label = short(a)) => `[${label}](${explorerAddress(a)})`;

export const when = (ts: number | string) =>
  `${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(Number(ts) * 1000))} UTC`;

export const clock = (ts: number | string) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(Number(ts) * 1000));
export const day = (ts: number | string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Number(ts) * 1000));

export function stamp(f: Facts): string {
  return f.live
    ? `Live values from the on-chain config, read through the price service at ${when(f.at)}.`
    : `The price service could not be reached, so these are the values read at ${when(f.at)}.`;
}
