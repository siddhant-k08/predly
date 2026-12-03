import { BPS, PRICE_SCALE, USD } from "./constants";

function trimZeros(s: string): string {
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
}

export function formatUsd(units: bigint, decimals = 2): string {
  const neg = units < 0n;
  const abs = neg ? -units : units;
  const scale = 10n ** BigInt(6 - decimals);
  const rounded = (abs + scale / 2n) / scale;
  const whole = rounded / 10n ** BigInt(decimals);
  const frac = (rounded % 10n ** BigInt(decimals)).toString().padStart(decimals, "0");
  const wholeStr = whole.toLocaleString("en-US");
  return `${neg ? "-" : ""}${decimals > 0 ? `${wholeStr}.${frac}` : wholeStr}`;
}

export function formatSignedUsd(units: bigint, decimals = 2): string {
  return units > 0n ? `+${formatUsd(units, decimals)}` : formatUsd(units, decimals);
}

export function formatPrice(price: bigint, decimals = 3): string {
  const n = Number(price) / Number(PRICE_SCALE);
  return n.toFixed(decimals);
}

export function formatCents(price: bigint, decimals = 1): string {
  return `${((Number(price) / Number(PRICE_SCALE)) * 100).toFixed(decimals)}¢`;
}

export function formatBps(bps: bigint | number, decimals = 2): string {
  return `${((Number(bps) / Number(BPS)) * 100).toFixed(decimals)}%`;
}

export function formatLeverage(leverageBps: bigint | number): string {
  return `${trimZeros((Number(leverageBps) / Number(BPS)).toFixed(2))}x`;
}

export function formatShares(shares: bigint, decimals = 2): string {
  return trimZeros(formatUsd(shares, decimals).replace(/,/g, ",")) || "0";
}

export function parseUsd(input: string): bigint {
  const s = input.trim().replace(/,/g, "");
  if (!/^\d*(\.\d{0,6})?$/.test(s) || s === "" || s === ".") throw new Error("Invalid amount");
  const [whole = "0", frac = ""] = s.split(".");
  return BigInt(whole || "0") * USD + BigInt((frac + "000000").slice(0, 6));
}

export function parsePrice(input: string): bigint {
  const n = Number(input);
  if (!Number.isFinite(n) || n < 0 || n > 1) throw new Error("Invalid price");
  return BigInt(Math.round(n * Number(PRICE_SCALE)));
}

export function priceToNumber(price: bigint): number {
  return Number(price) / Number(PRICE_SCALE);
}

export function usdToNumber(units: bigint): number {
  return Number(units) / Number(USD);
}
