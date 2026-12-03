import { formatUsd, PRICE_SCALE } from "@solpred/sdk";

export { formatBps, formatLeverage, formatSignedUsd, formatUsd, parseUsd } from "@solpred/sdk";

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function cents(price: bigint | string | number | null | undefined, digits = 1): string {
  if (price === null || price === undefined) return "—";
  const n = typeof price === "number" ? price : Number(price) / Number(PRICE_SCALE);
  return `${(n * 100).toFixed(digits)}¢`;
}

export const COLLATERAL = "devnet test USDC";

export function amount(units: bigint | string | null | undefined, digits = 2): string {
  if (units === null || units === undefined) return "—";
  return formatUsd(BigInt(units), digits);
}

export function money(units: bigint | string | null | undefined, digits = 2): string {
  if (units === null || units === undefined) return "—";
  return `${formatUsd(BigInt(units), digits)} ${COLLATERAL}`;
}

export function signedAmount(units: bigint | string | null | undefined, digits = 2): string {
  if (units === null || units === undefined) return "—";
  const v = BigInt(units);
  const s = formatUsd(v < 0n ? -v : v, digits);
  return v > 0n ? `+${s}` : v < 0n ? `−${s}` : s;
}

export function signedMoney(units: bigint | string | null | undefined, digits = 2): string {
  if (units === null || units === undefined) return "—";
  return `${signedAmount(units, digits)} ${COLLATERAL}`;
}

export function pct(fraction: number, digits = 1): string {
  return `${(fraction * 100).toFixed(digits)}%`;
}

export function shortAddress(a: string, n = 4): string {
  return a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a;
}

export function countdown(closeTs: bigint | string | number, now = Date.now() / 1000): string {
  const secs = Math.floor(Number(closeTs) - now);
  if (secs <= 0) return "Closed";
  const d = Math.floor(secs / 86_400);
  const h = Math.floor((secs % 86_400) / 3_600);
  const m = Math.floor((secs % 3_600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${secs % 60}s`;
  return `${secs}s`;
}

export function dateTime(ts: bigint | string | number | null | undefined): string {
  if (ts === null || ts === undefined) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(Number(ts) * 1000));
}

export function timeAgo(ts: number | null | undefined, now = Date.now() / 1000): string {
  if (ts === null || ts === undefined) return "—";
  const s = Math.max(0, Math.floor(now - ts));
  if (s < 60) return `${s}s ago`;
  if (s < 3_600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86_400) return `${Math.floor(s / 3_600)}h ago`;
  return dateTime(ts);
}
