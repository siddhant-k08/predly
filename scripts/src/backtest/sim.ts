
export type PricePoint = { t: number; o: number; l: number; c: number };

export type RiskParams = {
  maint: number;
  penalty: number;
  insuranceShare: number;
  partial: boolean;
  targetRatio: number;
  minRemaining: number;
  settleWindowSecs: number;
  trigger?: "close" | "low";
  latencySecs?: number;
  periodSecs?: number;
  maintFloor?: number;
  settlePenalty?: number;
  openFeeBps?: number;
  profitFeeBps?: number;
  flatBeforeCloseSecs?: number;
  floorShare?: number;
  partialBuffer?: boolean;
  fullyPaidExempt?: boolean;
  refuseDueOpens?: boolean;
  marginUsd?: number;
  minPartialValueUsd?: number;
  cutTolerance?: number;
};

export type Outcome = {
  liquidated: boolean;
  steps: number;
  firstLiqTtc: number | null;
  returned: number;
  penalty: number;
  shortfall: number;
  liquidatedInSettling: boolean;
  refused?: boolean;
  cut?: boolean;
  partials?: number;
  fulls?: number;
  openFee?: number;
  profitFee?: number;
};

export type Position = { e: number; shares: number; margin: number; openFee?: number };

export const bankruptcyPrice = (p: Position) => p.e - p.margin / p.shares;
export const liquidationPrice = (p: Position, maint: number, floor = 0) => {
  const pb = bankruptcyPrice(p);
  if (pb <= 0) return 0;
  return Math.max(pb / (1 - maint), pb + Math.min(floor, pb));
};
export const equity = (p: Position, x: number) => p.margin + p.shares * (x - p.e);

export function openPosition(e: number, leverage: number, openFeeBps = 0): Position {
  const fee = (leverage * openFeeBps) / 10_000;
  return { e, shares: leverage / e, margin: 1 - fee, openFee: fee };
}

export const floorFor = (p: Position, r: RiskParams) => Math.max(r.maintFloor ?? 0, (r.floorShare ?? 0) * p.e);

export const fullyPaid = (p: Position) => p.margin + (p.openFee ?? 0) >= p.shares * p.e - 1e-12;

export function due(p: Position, x: number, maint: number, floor: number): boolean {
  const E = equity(p, x);
  if (E <= maint * p.shares * x) return true;
  const pb = bankruptcyPrice(p);
  return floor > 0 && pb > 0 && E <= p.shares * Math.min(floor, pb);
}

export function partialFraction(p: Position, x: number, r: RiskParams): number {
  const E = equity(p, x);
  const line = Math.max(r.maint * x, Math.min(floorFor(p, r), x / 2));
  const want = r.partialBuffer ? (r.targetRatio / r.maint) * line * p.shares : r.targetRatio * p.shares * x;
  if (E <= 0) return 1;
  const f = (want - E) / (want - r.penalty * E);
  return Math.min(1, Math.max(0, f));
}

type Step = { position: Position | null; returned: number; penalty: number; shortfall: number };

export function flatten(p: Position, x: number, tolerance = 0): Position {
  const E = equity(p, x);
  const value = p.shares * x;
  if (E <= 0 || value <= E) return p;
  if (tolerance > 0 && p.margin >= tolerance * p.shares * p.e) return p;
  const f = 1 - E / value;
  return { e: p.e, shares: (1 - f) * p.shares, margin: p.margin + f * p.shares * (x - p.e), openFee: p.openFee };
}

export function liquidate(p: Position, x: number, r: RiskParams, allowPartial: boolean): Step {
  const E = equity(p, x);
  if (E <= 0) return { position: null, returned: 0, penalty: 0, shortfall: -E };
  const small = r.minPartialValueUsd !== undefined && p.shares * x * (r.marginUsd ?? 1) < r.minPartialValueUsd;
  let f = allowPartial && r.partial && !small ? partialFraction(p, x, r) : 1;
  if (r.partialBuffer && f < 1 - r.minRemaining) {
    const rest = { e: p.e, shares: (1 - f) * p.shares, margin: p.margin + f * p.shares * (x - p.e) - r.penalty * f * E };
    if (rest.margin < 0 || due(rest, x, r.maint, floorFor(p, r))) f = 1;
  }
  if (f >= 1 - r.minRemaining) {
    const pen = r.penalty * E;
    return { position: null, returned: E - pen, penalty: pen, shortfall: 0 };
  }
  const pen = r.penalty * f * E;
  const realised = f * p.shares * (x - p.e);
  return {
    position: { e: p.e, shares: (1 - f) * p.shares, margin: p.margin + realised - pen, openFee: p.openFee },
    returned: 0,
    penalty: pen,
    shortfall: 0,
  };
}

export function executionPrice(bar: PricePoint, line: number, r: RiskParams): number {
  const period = r.periodSecs ?? 60;
  const latency = r.latencySecs ?? 9;
  if (bar.o <= line) {
    const x = bar.o - (bar.o - bar.c) * Math.min(1, latency / period);
    return Math.max(Math.min(x, bar.o), Math.min(bar.c, bar.o));
  }
  const fall = bar.o - bar.c;
  if (fall <= 0) return line;
  const tCross = ((bar.o - line) / fall) * period;
  const x = bar.o - fall * Math.min(1, (tCross + latency) / period);
  return Math.min(line, Math.max(x, bar.c));
}

export function simulate(path: PricePoint[], entry: number, leverage: number, won: boolean, closeTs: number, r: RiskParams): Outcome {
  let pos: Position | null = openPosition(path[entry]!.c, leverage, r.openFeeBps ?? 0);
  const floor = floorFor(pos, r);
  const out: Outcome = {
    liquidated: false, steps: 0, firstLiqTtc: null, returned: 0, penalty: 0, shortfall: 0, liquidatedInSettling: false,
    refused: false, cut: false, partials: 0, fulls: 0, openFee: pos.openFee ?? 0, profitFee: 0,
  };
  if (r.refuseDueOpens && !fullyPaid(pos) && due(pos, pos.e, r.maint, floor)) {
    out.refused = true;
    out.returned = 1;
    return out;
  }
  const exempt = () => r.fullyPaidExempt === true && pos !== null && fullyPaid(pos);
  const record = (s: Step, ttc: number, settling: boolean) => {
    if (s.position) out.partials = (out.partials ?? 0) + 1;
    else out.fulls = (out.fulls ?? 0) + 1;
    out.liquidated = true;
    out.steps++;
    out.firstLiqTtc ??= ttc;
    out.returned += s.returned;
    out.penalty += s.penalty;
    out.shortfall += s.shortfall;
    if (settling) out.liquidatedInSettling = true;
    pos = s.position;
  };

  let flattened = false;
  for (let i = entry + 1; i < path.length && pos; i++) {
    const bar = path[i]!;
    if (!flattened && r.flatBeforeCloseSecs && closeTs - bar.t <= r.flatBeforeCloseSecs) {
      flattened = true;
      if (equity(pos, bar.o) > 0) {
        const before = pos.shares;
        pos = flatten(pos, bar.o, r.cutTolerance ?? 0);
        if (pos.shares < before) out.cut = true;
      }
    }
    for (let guard = 0; guard < 20 && pos && !exempt(); guard++) {
      const pl: number = liquidationPrice(pos, r.maint, floor);
      const worst = r.trigger === "low" ? bar.l : bar.c;
      if (worst > pl) break;
      record(liquidate(pos, executionPrice(bar, pl, r), r, true), closeTs - bar.t, false);
    }
  }
  if (!pos) return out;

  const last = path[path.length - 1]!.c;
  const result = won ? 1 : 0;
  if (r.settleWindowSecs > 0 && !won && !exempt()) {
    const pl = liquidationPrice(pos, r.maint, floor);
    if (pl > 0 && pl < last) {
      record(liquidate(pos, pl, { ...r, penalty: r.settlePenalty ?? r.penalty }, false), -r.settleWindowSecs * (1 - pl / last), true);
    }
  }
  if (pos) {
    const E = equity(pos, result);
    out.returned += Math.max(0, E);
    out.shortfall += Math.max(0, -E);
  }
  const profit = out.returned - 1;
  if (profit > 0) {
    out.profitFee = (profit * (r.profitFeeBps ?? 0)) / 10_000;
    out.returned -= out.profitFee;
  }
  return out;
}
