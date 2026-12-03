const SCALE = 1_000_000n;
const BPS = 10_000n;
const DAY = 86_400n;

const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;
const floorDiv = (a: bigint, b: bigint) => (a >= 0n ? a / b : -ceilDiv(-a, b));
const min = (a: bigint, b: bigint) => (a < b ? a : b);
const max = (a: bigint, b: bigint) => (a > b ? a : b);

export function opened(marginIn: bigint, leverageBps: bigint, price: bigint, openFeeBps: bigint) {
  const notional = (marginIn * leverageBps) / BPS;
  const openFee = ceilDiv(notional * openFeeBps, BPS);
  const shares = (notional * SCALE) / price;
  return { notional, openFee, margin: marginIn - openFee, shares, maxPayout: ceilDiv(shares * (SCALE - price), SCALE) };
}

export const holdingFee = (notional: bigint, bpsPerDay: bigint, seconds: bigint) => (notional * bpsPerDay * seconds) / (BPS * DAY);

export const gain = (shares: bigint, entry: bigint, exit: bigint) => floorDiv(shares * (exit - entry), SCALE);

export function closed(margin: bigint, shares: bigint, entry: bigint, exit: bigint, accrued: bigint, profitFeeBps: bigint, protocolShareBps: bigint) {
  const g = gain(shares, entry, exit);
  if (g > 0n) {
    const profitFee = ceilDiv(g * profitFeeBps, BPS);
    const gross = margin + g - profitFee;
    const fee = min(accrued, gross);
    return { gain: g, profitFee, toProtocol: (profitFee * protocolShareBps) / BPS, holdingFee: fee, paidOut: gross - fee };
  }
  const left = max(margin + g, 0n);
  const fee = min(accrued, left);
  return { gain: g, profitFee: 0n, toProtocol: 0n, holdingFee: fee, paidOut: left - fee };
}

export function lines(margin: bigint, shares: bigint, entry: bigint, accrued: bigint, maintBps: bigint, floorEntryBps: bigint) {
  const bankruptcy = ceilDiv(entry * shares - (margin - accrued) * SCALE, shares);
  const buffer = ceilDiv(entry * floorEntryBps, BPS);
  return {
    bankruptcy,
    buffer,
    maintenanceLine: Number(bankruptcy * BPS) / Number(BPS - maintBps),
    floorLine: bankruptcy + min(buffer, bankruptcy),
  };
}

export function partial(margin: bigint, shares: bigint, entry: bigint, mark: bigint, accrued: bigint, r: { maintBps: bigint; buffer: bigint; targetBps: bigint; penaltyBps: bigint }) {
  const equity = margin + gain(shares, entry, mark) - accrued;
  const line = max(ceilDiv(mark * r.maintBps, BPS), min(r.buffer, mark / 2n));
  const target = ceilDiv(shares * ceilDiv(line * r.targetBps, r.maintBps), SCALE);
  const sharesClosed = max(1n, ceilDiv(shares * (target - equity) * BPS, target * BPS - r.penaltyBps * equity));
  const penalty = ceilDiv(equity * sharesClosed * r.penaltyBps, shares * BPS);
  return { equity, line, target, sharesClosed, penalty };
}

export function liquidatedInFull(equity: bigint, shares: bigint, mark: bigint, penaltyBps: bigint) {
  const left = max(equity, 0n);
  const penalty = min(ceilDiv(left * penaltyBps, BPS), left);
  return { penalty, returned: left - penalty, closePrice: left > 0n ? mark - ceilDiv(penalty * SCALE, shares) : 0n };
}

export const voidRefund = (margin: bigint, openFee: bigint, holdingFeesPaid: bigint) => margin + openFee + holdingFeesPaid;
