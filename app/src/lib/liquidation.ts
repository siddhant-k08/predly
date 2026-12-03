import type { ConfigParamsDto } from "./types";

export function liquidationRule(p: ConfigParamsDto): { keepsPct: number; partial: boolean; text: string } {
  const keepsPct = Math.max(0, 100 - p.liqPenaltyBps / 100);
  const partial = p.liqPartial && keepsPct > 0;
  const text =
    keepsPct === 0
      ? "the position is closed and you lose the remaining margin."
      : partial
        ? `just enough of it closes to restore its health, and you keep ${keepsPct}% of what is left on the part that closes. A small position, or one with little left, closes in full.`
        : `it closes and you get back ${keepsPct}% of what is left.`;
  return { keepsPct, partial, text };
}
