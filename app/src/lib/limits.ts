const HALF_CENT = 5_000n;

export function priceLimit(kind: "open" | "close", shown: bigint, slippageBps: number): bigint {
  const rel = (shown * BigInt(slippageBps)) / 10_000n;
  const tolerance = rel > HALF_CENT ? rel : HALF_CENT;
  if (kind === "open") return shown + tolerance;
  return shown > tolerance ? shown - tolerance : 0n;
}
