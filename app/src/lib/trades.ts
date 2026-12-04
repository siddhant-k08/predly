type TradeLike = { name: string; data: Record<string, unknown> };

export type TradeSize = { usdc: string } | { shares: bigint };

const LABEL: Record<string, string> = {
  PositionOpened: "Opened",
  MarginAdded: "Margin added",
  PositionReduced: "Partly closed",
  PositionDeleveraged: "Cut to 1x",
  PositionClosed: "Closed",
  PositionLiquidated: "Liquidated",
  PositionSettled: "Settled",
};

const text = (v: unknown) => (typeof v === "string" ? v : null);
const units = (v: unknown) => (typeof v === "string" && /^\d+$/.test(v) ? BigInt(v) : null);
const fewer = (before: unknown, after: unknown) => {
  const [b, a] = [units(before), units(after)];
  return b === null || a === null ? null : b - a;
};

export function tradeLabel({ name, data: d }: TradeLike): string {
  if (name === "PositionLiquidated" && d.full === false) return "Partly liquidated";
  if (name === "ClosingProcessed") return d.cut === true ? "Cut to 1x at closing" : "Closed out at closing";
  return LABEL[name] ?? name;
}

export function tradePrice({ name, data: d }: TradeLike): string | null {
  switch (name) {
    case "PositionOpened":
      return text(d.entryPrice);
    case "PositionReduced":
    case "PositionClosed":
      return text(d.exitPrice);
    case "PositionLiquidated":
    case "PositionDeleveraged":
      return text(d.markPrice);
    case "ClosingProcessed":
      return text(d.mark);
    case "PositionSettled":
      return d.voided === true ? null : d.won === true ? "1000000" : "0";
    default:
      return null;
  }
}

export function tradeSize({ name, data: d }: TradeLike): TradeSize | null {
  const shares = (v: bigint | null) => (v === null ? null : { shares: v });
  switch (name) {
    case "PositionOpened": {
      const notional = text(d.notional);
      return notional === null ? null : { usdc: notional };
    }
    case "PositionReduced":
      return shares(units(d.sharesClosed));
    case "PositionLiquidated":
      return shares(units(d.full === false ? d.sharesClosed : d.shares));
    case "PositionDeleveraged":
      return shares(fewer(d.sharesBefore, d.sharesAfter));
    case "ClosingProcessed":
      return shares(d.cut === true ? fewer(d.sharesBefore, d.sharesAfter) : units(d.sharesBefore));
    case "PositionClosed":
    case "PositionSettled":
      return shares(units(d.shares));
    default:
      return null;
  }
}
