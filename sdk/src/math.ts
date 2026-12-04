import {
  BPS,
  MAX_HOLDING_FEE_ELAPSED_SECS,
  PRICE_SCALE,
  SECONDS_PER_DAY,
  VIRTUAL_LP_ASSETS,
  VIRTUAL_LP_SHARES,
} from "./constants";

const U64_MAX = (1n << 64n) - 1n;

export class VaultMathError extends Error {}

function u64(v: bigint): bigint {
  if (v < 0n || v > U64_MAX) throw new VaultMathError("MathOverflow");
  return v;
}

export function floorDiv(a: bigint, d: bigint): bigint {
  const q = a / d;
  return a % d !== 0n && a < 0n ? q - 1n : q;
}

export function mulDivFloor(a: bigint, b: bigint, d: bigint): bigint {
  if (d === 0n) throw new VaultMathError("MathOverflow");
  return u64((a * b) / d);
}

export function mulDivCeil(a: bigint, b: bigint, d: bigint): bigint {
  if (d === 0n) throw new VaultMathError("MathOverflow");
  return u64((a * b + d - 1n) / d);
}

export function minBig(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

export function maxBig(a: bigint, b: bigint): bigint {
  return a > b ? a : b;
}

export type OpenAmounts = {
  notional: bigint;
  openFee: bigint;
  margin: bigint;
  shares: bigint;
  maxPayout: bigint;
};

export function openAmounts(
  marginIn: bigint,
  leverageBps: bigint,
  price: bigint,
  openFeeBps: bigint,
): OpenAmounts {
  if (price <= 0n || price >= PRICE_SCALE) throw new VaultMathError("InvalidPrice");
  const notional = mulDivFloor(marginIn, leverageBps, BPS);
  const openFee = mulDivCeil(notional, openFeeBps, BPS);
  if (openFee > marginIn) throw new VaultMathError("MarginTooLow");
  const margin = marginIn - openFee;
  const shares = mulDivFloor(notional, PRICE_SCALE, price);
  if (shares === 0n) throw new VaultMathError("ZeroShares");
  const maxPayout = mulDivCeil(shares, PRICE_SCALE - price, PRICE_SCALE);
  return { notional, openFee, margin, shares, maxPayout };
}

export type MarginStepLike = { withinSecs: number | bigint; marginBps: number | bigint };

export type EntryMarginParts = {
  timeBps: bigint;
  usedBps: bigint;
  addonBps: bigint;
  totalBps: bigint;
};

export function entryMarginParts(
  baseBps: bigint,
  steps: readonly MarginStepLike[],
  secsToClose: bigint,
  oiStartBps: bigint,
  oiAddonBps: bigint,
  reservedAfter: bigint,
  marketCap: bigint,
): EntryMarginParts {
  let timeBps = baseBps;
  for (const s of steps) {
    const within = BigInt(s.withinSecs);
    if (within > 0n && secsToClose < within) timeBps = maxBig(timeBps, BigInt(s.marginBps));
  }
  const usedBps = marketCap === 0n ? BPS : minBig(mulDivCeil(reservedAfter, BPS, marketCap), BPS);
  const start = minBig(oiStartBps, BPS);
  const addonBps = usedBps <= start || oiAddonBps === 0n ? 0n : mulDivCeil(oiAddonBps, usedBps - start, BPS - start);
  return { timeBps, usedBps, addonBps, totalBps: minBig(timeBps + addonBps, BPS) };
}

export function entryMarginBps(
  baseBps: bigint,
  steps: readonly MarginStepLike[],
  secsToClose: bigint,
  oiStartBps: bigint,
  oiAddonBps: bigint,
  reservedAfter: bigint,
  marketCap: bigint,
): bigint {
  return entryMarginParts(baseBps, steps, secsToClose, oiStartBps, oiAddonBps, reservedAfter, marketCap).totalBps;
}

export function pnl(shares: bigint, entryPrice: bigint, mark: bigint): bigint {
  return floorDiv(shares * (mark - entryPrice), PRICE_SCALE);
}

export const BORROW_INDEX_SCALE = 1_000_000_000_000n;

export type BorrowCurveLike = {
  startTs: bigint;
  minBpsPerDay: number;
  kinkUtilizationBps: number;
  kinkBpsPerDay: number;
  maxBpsPerDay: number;
};

export type BorrowPoolLike = { reserved: bigint; lpAssets: bigint; borrowIndex: bigint; borrowIndexTs: bigint; borrow: BorrowCurveLike };

export function utilizationBps(reserved: bigint, lpAssets: bigint): bigint {
  if (lpAssets === 0n) return reserved > 0n ? BPS : 0n;
  const u = (reserved * BPS) / lpAssets;
  return u > BPS ? BPS : u;
}

export function borrowRateBpsPerDay(c: BorrowCurveLike, utilization: bigint): bigint {
  const u = utilization > BPS ? BPS : utilization;
  const [low, mid, high, kink] = [BigInt(c.minBpsPerDay), BigInt(c.kinkBpsPerDay), BigInt(c.maxBpsPerDay), BigInt(c.kinkUtilizationBps)];
  const rise = (a: bigint, b: bigint) => (a > b ? a - b : 0n);
  if (kink === 0n) return low + (rise(high, low) * u) / BPS;
  if (u <= kink) return low + (rise(mid, low) * u) / kink;
  return mid + (rise(high, mid) * (u - kink)) / (BPS - kink);
}

export function borrowIndexAfter(index: bigint, rateBpsPerDay: bigint, elapsedSecs: bigint): bigint {
  if (elapsedSecs <= 0n || rateBpsPerDay === 0n) return index;
  return index + (rateBpsPerDay * elapsedSecs * BORROW_INDEX_SCALE) / (BPS * SECONDS_PER_DAY);
}

export function borrowFee(base: bigint, indexNow: bigint, indexEntry: bigint): bigint {
  const grown = indexNow > indexEntry ? indexNow - indexEntry : 0n;
  return u64((base * grown) / BORROW_INDEX_SCALE);
}

export function borrowIndexAt(pool: BorrowPoolLike, now: bigint): bigint {
  const start = pool.borrow.startTs;
  if (start === 0n) return pool.borrowIndex;
  const from = pool.borrowIndexTs > start ? pool.borrowIndexTs : start;
  if (now <= from) return pool.borrowIndex;
  return borrowIndexAfter(pool.borrowIndex, borrowRateBpsPerDay(pool.borrow, utilizationBps(pool.reserved, pool.lpAssets)), now - from);
}

export function timeFee(
  holdingFeeBpsPerDay: bigint,
  pool: BorrowPoolLike,
  position: { lastFeeTs: bigint; borrowIndex: bigint },
  notional: bigint,
  maxPayout: bigint,
  flatUntil: bigint,
  now: bigint,
): bigint {
  const start = pool.borrow.startTs;
  const flatEnd = start > 0n && flatUntil > start ? start : flatUntil;
  const flat = holdingFee(notional, holdingFeeBpsPerDay, position.lastFeeTs, flatEnd);
  const borrow = start > 0n ? borrowFee(maxPayout, borrowIndexAt(pool, now), position.borrowIndex) : 0n;
  return flat + borrow;
}

export function holdingFee(
  notional: bigint,
  bpsPerDay: bigint,
  fromTs: bigint,
  toTs: bigint,
): bigint {
  let elapsed = toTs - fromTs;
  if (elapsed < 0n) elapsed = 0n;
  if (elapsed > MAX_HOLDING_FEE_ELAPSED_SECS) elapsed = MAX_HOLDING_FEE_ELAPSED_SECS;
  if (elapsed === 0n || bpsPerDay === 0n) return 0n;
  return u64((notional * bpsPerDay * elapsed) / (BPS * SECONDS_PER_DAY));
}

export function positionValue(shares: bigint, mark: bigint): bigint {
  return mulDivFloor(shares, mark, PRICE_SCALE);
}

export function equity(margin: bigint, pnlValue: bigint, fee: bigint): bigint {
  return margin + pnlValue - fee;
}

export function isLiquidatable(
  margin: bigint,
  shares: bigint,
  entryPrice: bigint,
  mark: bigint,
  accruedHoldingFee: bigint,
  maintMarginBps: bigint,
): boolean {
  const eq = equity(margin, pnl(shares, entryPrice, mark), accruedHoldingFee);
  const value = positionValue(shares, mark);
  return eq * BPS <= value * maintMarginBps;
}

export function marginRatioBps(
  margin: bigint,
  shares: bigint,
  entryPrice: bigint,
  mark: bigint,
  accruedHoldingFee: bigint,
): bigint {
  const eq = equity(margin, pnl(shares, entryPrice, mark), accruedHoldingFee);
  const value = positionValue(shares, mark);
  if (value === 0n) return eq > 0n ? BPS * 100n : -BPS;
  return floorDiv(eq * BPS, value);
}

export function bankruptcyPrice(margin: bigint, shares: bigint, entryPrice: bigint, accruedHoldingFee = 0n): bigint {
  if (shares === 0n) return 0n;
  const num = entryPrice * shares - (margin - accruedHoldingFee) * PRICE_SCALE;
  if (num <= 0n) return 0n;
  return u64((num + shares - 1n) / shares);
}

export function liqFloorFor(fixed: bigint, entryBps: bigint, entryPrice: bigint): bigint {
  return maxBig(fixed, mulDivCeil(entryPrice, entryBps, BPS));
}

export function liqFloorOf(
  c: { liqFloor?: number | bigint; liqFloorEntryBps?: number | bigint },
  entryPrice: bigint,
): bigint {
  return liqFloorFor(BigInt(c.liqFloor ?? 0), BigInt(c.liqFloorEntryBps ?? 0), entryPrice);
}

export function liquidationDue(
  margin: bigint,
  shares: bigint,
  entryPrice: bigint,
  mark: bigint,
  accruedHoldingFee: bigint,
  maintMarginBps: bigint,
  floor = 0n,
): boolean {
  if (isLiquidatable(margin, shares, entryPrice, mark, accruedHoldingFee, maintMarginBps)) return true;
  if (floor === 0n) return false;
  const pb = bankruptcyPrice(margin, shares, entryPrice, accruedHoldingFee);
  if (pb === 0n) return false;
  const eq = equity(margin, pnl(shares, entryPrice, mark), accruedHoldingFee);
  return eq * PRICE_SCALE <= shares * minBig(floor, pb);
}

export function liquidationPrice(
  margin: bigint,
  shares: bigint,
  entryPrice: bigint,
  maintMarginBps: bigint,
  accruedHoldingFee = 0n,
  floor = 0n,
): bigint {
  if (shares === 0n) return 0n;
  const net = margin - accruedHoldingFee;
  const num = (entryPrice * shares - net * PRICE_SCALE) * BPS;
  const den = shares * (BPS - maintMarginBps);
  let p = den > 0n ? floorDiv(num, den) : 0n;
  const pb = floor > 0n ? bankruptcyPrice(margin, shares, entryPrice, accruedHoldingFee) : 0n;
  if (pb > 0n) p = maxBig(p, pb + minBig(floor, pb));
  if (p < 0n) p = 0n;
  if (p > PRICE_SCALE) p = PRICE_SCALE;
  const liq = (x: bigint) =>
    liquidationDue(margin, shares, entryPrice, x, accruedHoldingFee, maintMarginBps, floor);
  while (p > 0n && !liq(p)) p -= 1n;
  while (p < PRICE_SCALE && liq(p + 1n)) p += 1n;
  return liq(p) ? p : 0n;
}

export function fullyPaid(margin: bigint, openFee: bigint, holdingFeePaid: bigint, shares: bigint, entryPrice: bigint): boolean {
  return margin + openFee + holdingFeePaid >= mulDivCeil(shares, entryPrice, PRICE_SCALE);
}

export function needsClosing(margin: bigint, openFee: bigint, holdingFeePaid: bigint, shares: bigint, entryPrice: bigint): boolean {
  return !fullyPaid(margin, openFee, holdingFeePaid, shares, entryPrice);
}

export function positionLiquidatable(
  margin: bigint,
  openFee: bigint,
  holdingFeePaid: bigint,
  shares: bigint,
  entryPrice: bigint,
  mark: bigint,
  accruedHoldingFee: bigint,
  maintMarginBps: bigint,
  floor = 0n,
): boolean {
  if (fullyPaid(margin, openFee, holdingFeePaid, shares, entryPrice)) return false;
  return liquidationDue(margin, shares, entryPrice, mark, accruedHoldingFee, maintMarginBps, floor);
}

export function maxOpenLeverageBps(
  steps: readonly bigint[],
  marginIn: bigint,
  price: bigint,
  openFeeBps: bigint,
  maintMarginBps: bigint,
  floor: bigint,
): bigint | null {
  let best: bigint | null = null;
  for (const lev of steps) {
    try {
      const o = openAmounts(marginIn, lev, price, openFeeBps);
      if (!positionLiquidatable(o.margin, o.openFee, 0n, o.shares, price, price, 0n, maintMarginBps, floor)) {
        best = best === null || lev > best ? lev : best;
      }
    } catch {
    }
  }
  return best;
}

export type LiquidationRule = {
  maintBps: bigint;
  floor: bigint;
  partial: boolean;
  targetBps: bigint;
  penaltyBps: bigint;
  minRemainingBps: bigint;
  minPartialValue: bigint;
  profitFeeBps: bigint;
  protocolShareBps: bigint;
};

export function liquidationRuleOf(c: {
  maintMarginBps: number | bigint;
  liqFloor: number | bigint;
  liqFloorEntryBps?: number | bigint;
  liqPartial: boolean;
  liqTargetBps: number | bigint;
  liqPenaltyBps: number | bigint;
  liqMinRemainingBps: number | bigint;
  liqMinPartialValue: number | bigint | string;
  profitFeeBps: number | bigint;
  protocolShareBps: number | bigint;
}, entryPrice: bigint): LiquidationRule {
  return {
    maintBps: BigInt(c.maintMarginBps),
    floor: liqFloorOf(c, entryPrice),
    partial: c.liqPartial,
    targetBps: BigInt(c.liqTargetBps),
    penaltyBps: BigInt(c.liqPenaltyBps),
    minRemainingBps: BigInt(c.liqMinRemainingBps),
    minPartialValue: BigInt(c.liqMinPartialValue),
    profitFeeBps: BigInt(c.profitFeeBps),
    protocolShareBps: BigInt(c.protocolShareBps),
  };
}

export type LiquidationAmounts = {
  full: boolean;
  closedShares: bigint;
  shares: bigint;
  margin: bigint;
  equity: bigint;
  bankruptcyPrice: bigint;
  closePrice: bigint;
  pnl: bigint;
  penalty: bigint;
  toTrader: bigint;
  shortfall: bigint;
  profitFee: bigint;
  toProtocol: bigint;
  holdingFee: bigint;
  lpDelta: bigint;
  marginDelta: bigint;
};

const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;
const satSub = (a: bigint, b: bigint) => (a > b ? a - b : 0n);

export function liquidationAmounts(
  margin: bigint,
  shares: bigint,
  entryPrice: bigint,
  mark: bigint,
  accruedHoldingFee: bigint,
  rule: LiquidationRule,
): LiquidationAmounts {
  if (mark > PRICE_SCALE) throw new VaultMathError("InvalidPrice");
  const eq = equity(margin, pnl(shares, entryPrice, mark), accruedHoldingFee);
  const pb = bankruptcyPrice(margin, shares, entryPrice, accruedHoldingFee);
  const partial = partialLiquidation(margin, shares, entryPrice, mark, accruedHoldingFee, rule, eq, pb);
  if (partial) return partial;
  const c = closeAmounts(margin, shares, entryPrice, mark, accruedHoldingFee, rule.profitFeeBps, rule.protocolShareBps);
  const penalty = minBig(mulDivCeil(c.toTrader, rule.penaltyBps, BPS), c.toTrader);
  return {
    full: true,
    closedShares: shares,
    shares: 0n,
    margin: 0n,
    equity: eq,
    bankruptcyPrice: pb,
    closePrice: c.toTrader > 0n && shares > 0n ? satSub(mark, mulDivCeil(penalty, PRICE_SCALE, shares)) : pb,
    pnl: c.pnl,
    penalty,
    toTrader: c.toTrader - penalty,
    shortfall: eq < 0n ? -eq : 0n,
    profitFee: c.profitFee,
    toProtocol: c.toProtocol,
    holdingFee: c.holdingFee,
    lpDelta: c.lpDelta + penalty,
    marginDelta: -margin,
  };
}

function partialLiquidation(
  margin: bigint,
  shares: bigint,
  entryPrice: bigint,
  mark: bigint,
  fee: bigint,
  rule: LiquidationRule,
  eq: bigint,
  pb: bigint,
): LiquidationAmounts | null {
  const value = positionValue(shares, mark);
  if (!rule.partial || eq <= 0n || mark === 0n || shares < 2n || value < rule.minPartialValue || margin < fee) return null;
  const ratioLine = mulDivCeil(mark, rule.maintBps, BPS);
  const line = maxBig(ratioLine, minBig(rule.floor, mark / 2n));
  const perShare = mulDivCeil(line, rule.targetBps, rule.maintBps);
  const want = mulDivCeil(shares, perShare, PRICE_SCALE);
  const num = satSub(want, eq) * BPS;
  const den = satSub(want * BPS, rule.penaltyBps * eq);
  if (den === 0n) return null;
  const closed = maxBig(ceilDiv(shares * num, den), 1n);
  if (closed >= shares) return null;
  const kept = shares - closed;
  if (kept * BPS < shares * rule.minRemainingBps) return null;
  const realised = pnl(closed, entryPrice, mark);
  const profitFee = realised > 0n ? mulDivCeil(realised, rule.profitFeeBps, BPS) : 0n;
  const toProtocol = mulDivFloor(profitFee, rule.protocolShareBps, BPS);
  const penalty = u64(ceilDiv(eq * closed * rule.penaltyBps, shares * BPS));
  const newMargin = margin - fee + realised - profitFee - penalty;
  if (newMargin < 0n) return null;
  if (liquidationDue(newMargin, kept, entryPrice, mark, 0n, rule.maintBps, rule.floor)) return null;
  const marginDelta = newMargin - margin;
  return {
    full: false,
    closedShares: closed,
    shares: kept,
    margin: newMargin,
    equity: eq,
    bankruptcyPrice: pb,
    closePrice: satSub(mark, mulDivCeil(penalty, PRICE_SCALE, closed)),
    pnl: realised,
    penalty,
    toTrader: 0n,
    shortfall: 0n,
    profitFee,
    toProtocol,
    holdingFee: fee,
    lpDelta: -marginDelta - toProtocol,
    marginDelta,
  };
}

export type CloseAmounts = {
  pnl: bigint;
  profitFee: bigint;
  toProtocol: bigint;
  holdingFee: bigint;
  toTrader: bigint;
  lpDelta: bigint;
};

export function closeAmounts(
  margin: bigint,
  shares: bigint,
  entryPrice: bigint,
  exitPrice: bigint,
  accruedHoldingFee: bigint,
  profitFeeBps: bigint,
  protocolShareBps: bigint,
): CloseAmounts {
  const p = pnl(shares, entryPrice, exitPrice);
  if (p > 0n) {
    const gain = u64(p);
    const profitFee = mulDivCeil(gain, profitFeeBps, BPS);
    const toProtocol = mulDivFloor(profitFee, protocolShareBps, BPS);
    const netGain = gain - profitFee;
    const gross = margin + netGain;
    const fee = minBig(accruedHoldingFee, gross);
    return {
      pnl: p,
      profitFee,
      toProtocol,
      holdingFee: fee,
      toTrader: gross - fee,
      lpDelta: fee - netGain - toProtocol,
    };
  }
  const afterLoss = maxBig(margin + p, 0n);
  const fee = minBig(accruedHoldingFee, afterLoss);
  const toTrader = afterLoss - fee;
  return {
    pnl: p,
    profitFee: 0n,
    toProtocol: 0n,
    holdingFee: fee,
    toTrader,
    lpDelta: margin - toTrader,
  };
}

export type DeleverageAmounts = {
  shares: bigint;
  margin: bigint;
  closedShares: bigint;
  pnl: bigint;
  profitFee: bigint;
  toProtocol: bigint;
  holdingFee: bigint;
  lpDelta: bigint;
  marginDelta: bigint;
};

export function deleverageAmounts(
  margin: bigint,
  shares: bigint,
  entryPrice: bigint,
  mark: bigint,
  accruedHoldingFee: bigint,
  profitFeeBps: bigint,
  protocolShareBps: bigint,
): DeleverageAmounts {
  if (mark > PRICE_SCALE) throw new VaultMathError("InvalidPrice");
  const cost = mulDivCeil(shares, entryPrice, PRICE_SCALE);
  if (margin - accruedHoldingFee >= cost) throw new VaultMathError("AlreadyDeleveraged");
  const eq = equity(margin, pnl(shares, entryPrice, mark), accruedHoldingFee);
  if (eq <= 0n || mark === 0n) throw new VaultMathError("PositionInsolvent");
  const keepFor = (fee: bigint) => minBig(mulDivFloor(maxBig(eq - fee - 2n, 0n), PRICE_SCALE, mark), shares);
  const feeOn = (keep: bigint) => {
    const r = pnl(shares - keep, entryPrice, mark);
    return r > 0n ? mulDivCeil(r, profitFeeBps, BPS) : 0n;
  };
  const gainAll = maxBig(pnl(shares, entryPrice, mark), 0n);
  const feeMax = mulDivCeil(gainAll, profitFeeBps, BPS);
  const keep1 = keepFor(feeMax);
  let keep = maxBig(keepFor(feeOn(keep1)), keep1);
  for (let i = 0; i < 64; i++) {
    const closed = shares - keep;
    const realised = pnl(closed, entryPrice, mark);
    const profitFee = realised > 0n ? mulDivCeil(realised, profitFeeBps, BPS) : 0n;
    const available = margin + realised - profitFee;
    const holdingFee = minBig(accruedHoldingFee, maxBig(available, 0n));
    const newMargin = available - holdingFee;
    const need = mulDivCeil(keep, entryPrice, PRICE_SCALE);
    if (newMargin >= need || keep === 0n) {
      const toProtocol = mulDivFloor(profitFee, protocolShareBps, BPS);
      const marginDelta = newMargin - margin;
      return {
        shares: keep,
        margin: maxBig(newMargin, 0n),
        closedShares: closed,
        pnl: realised,
        profitFee,
        toProtocol,
        holdingFee,
        lpDelta: -marginDelta - toProtocol,
        marginDelta,
      };
    }
    keep -= 1n;
  }
  throw new VaultMathError("MathOverflow");
}

export function lpSharesForDeposit(amount: bigint, lpAssets: bigint, lpSupply: bigint): bigint {
  return mulDivFloor(amount, lpSupply + VIRTUAL_LP_SHARES, lpAssets + VIRTUAL_LP_ASSETS);
}

export function reduceSlice(margin: bigint, shares: bigint, entryPrice: bigint, notional: bigint, closeShares: bigint): [bigint, bigint] {
  if (closeShares <= 0n || closeShares >= shares) throw new Error("close between 1 share and the whole position");
  const sliceMargin = mulDivFloor(margin, closeShares, shares);
  const remainingNotional = mulDivFloor(shares - closeShares, entryPrice, PRICE_SCALE);
  return [sliceMargin, notional - remainingNotional];
}

export function lpFeeIncome(holdingFee: bigint, profitFee: bigint, toProtocol: bigint): bigint {
  return holdingFee + (profitFee > toProtocol ? profitFee - toProtocol : 0n);
}

export function insuranceShare(lpFees: bigint, feeBps: bigint, penalty = 0n, penaltyBps = 0n): bigint {
  return mulDivFloor(lpFees, feeBps, BPS) + mulDivFloor(penalty, penaltyBps, BPS);
}

export function poolValueOnClose(c: CloseAmounts, insuranceFeeBps: bigint): bigint {
  return c.lpDelta - insuranceShare(lpFeeIncome(c.holdingFee, c.profitFee, c.toProtocol), insuranceFeeBps);
}

export const LP_PRICE_SCALE = 1_000_000_000_000n;

export function lpPriceBand(lpAssets: bigint, reserved: bigint, totalMargin: bigint, lpSupply: bigint): [bigint, bigint] {
  const supply = lpSupply + VIRTUAL_LP_SHARES;
  const low = (lpAssets > reserved ? lpAssets - reserved : 0n) + VIRTUAL_LP_ASSETS;
  const high = lpAssets + totalMargin + VIRTUAL_LP_ASSETS;
  return [mulDivFloor(low, LP_PRICE_SCALE, supply), mulDivCeil(high, LP_PRICE_SCALE, supply)];
}

export function lpQuotePrice(nav: bigint, lpSupply: bigint): bigint {
  return mulDivFloor((nav > 0n ? nav : 0n) + VIRTUAL_LP_ASSETS, LP_PRICE_SCALE, lpSupply + VIRTUAL_LP_SHARES);
}

export function lpSharesAtPrice(amount: bigint, sharePrice: bigint): bigint {
  if (sharePrice <= 0n) throw new Error("share price must be positive");
  return mulDivFloor(amount, LP_PRICE_SCALE, sharePrice);
}

export function lpUsdcAtPrice(shares: bigint, sharePrice: bigint): bigint {
  return mulDivFloor(shares, sharePrice, LP_PRICE_SCALE);
}

export function lpAssetsForShares(shares: bigint, lpAssets: bigint, lpSupply: bigint): bigint {
  return mulDivFloor(shares, lpAssets + VIRTUAL_LP_ASSETS, lpSupply + VIRTUAL_LP_SHARES);
}

export function lpSharePrice(lpAssets: bigint, lpSupply: bigint): bigint {
  return lpAssetsForShares(PRICE_SCALE, lpAssets, lpSupply);
}


export type PositionLike = {
  shares: bigint;
  entryPrice: bigint;
  notional: bigint;
  margin: bigint;
  lastFeeTs: bigint;
  openFee?: bigint;
  holdingFeePaid?: bigint;
};

export type FeeParams = {
  holdingFeeBpsPerDay: number | bigint;
  maintMarginBps: number | bigint;
  liqFloor?: number | bigint;
  liqFloorEntryBps?: number | bigint;
  profitFeeBps: number | bigint;
  protocolShareBps: number | bigint;
};

export type PositionHealth = {
  mark: bigint;
  pnl: bigint;
  accruedHoldingFee: bigint;
  equity: bigint;
  value: bigint;
  marginRatioBps: bigint;
  liquidatable: boolean;
  liquidationPrice: bigint;
  closeValue: bigint;
};

export function positionHealth(
  pos: PositionLike,
  mark: bigint,
  nowTs: bigint,
  cfg: FeeParams,
): PositionHealth {
  const fee = holdingFee(pos.notional, BigInt(cfg.holdingFeeBpsPerDay), pos.lastFeeTs, nowTs);
  const p = pnl(pos.shares, pos.entryPrice, mark);
  const maint = BigInt(cfg.maintMarginBps);
  const floor = liqFloorOf(cfg, pos.entryPrice);
  const paid =
    pos.openFee !== undefined && fullyPaid(pos.margin, pos.openFee, pos.holdingFeePaid ?? 0n, pos.shares, pos.entryPrice);
  const close = closeAmounts(
    pos.margin,
    pos.shares,
    pos.entryPrice,
    mark,
    fee,
    BigInt(cfg.profitFeeBps),
    BigInt(cfg.protocolShareBps),
  );
  return {
    mark,
    pnl: p,
    accruedHoldingFee: fee,
    equity: equity(pos.margin, p, fee),
    value: positionValue(pos.shares, mark),
    marginRatioBps: marginRatioBps(pos.margin, pos.shares, pos.entryPrice, mark, fee),
    liquidatable: !paid && liquidationDue(pos.margin, pos.shares, pos.entryPrice, mark, fee, maint, floor),
    liquidationPrice: paid ? 0n : liquidationPrice(pos.margin, pos.shares, pos.entryPrice, maint, fee, floor),
    closeValue: close.toTrader,
  };
}
