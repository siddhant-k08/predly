import { PRICE_SCALE, vaultMath } from "@solpred/sdk";

export type WinParams = { profitFeeBps: number; protocolShareBps: number; holdingFeeBpsPerDay: number };
export type Opened = { margin: bigint; shares: bigint; notional: bigint; openFee: bigint };
export type Cut = { mark: bigint; feeToCut: bigint; feeAfterCut: bigint };

export function payoutAfterCut(o: Opened, entryPrice: bigint, p: WinParams, cut: Cut): { payout: bigint; sharesKept: bigint } {
  const [profitFee, protocolShare] = [BigInt(p.profitFeeBps), BigInt(p.protocolShareBps)];
  const d = vaultMath.deleverageAmounts(o.margin, o.shares, entryPrice, cut.mark, cut.feeToCut, profitFee, protocolShare);
  const won = vaultMath.closeAmounts(d.margin, d.shares, entryPrice, PRICE_SCALE, cut.feeAfterCut, profitFee, protocolShare);
  return { payout: won.toTrader, sharesKept: d.shares };
}

export function estimatedWinPayout(
  o: Opened,
  entryPrice: bigint,
  p: WinParams,
  at: { mark: bigint; nowSecs: number; reduceOnlyTs: number; closeTs: number },
): { payout: bigint; cutTo1x: boolean } {
  const bps = BigInt(p.holdingFeeBpsPerDay);
  const now = BigInt(Math.floor(at.nowSecs));
  const [cutAt, close] = [BigInt(at.reduceOnlyTs), BigInt(at.closeTs)];
  const fee = (notional: bigint, from: bigint, to: bigint) => (to > from ? vaultMath.holdingFee(notional, bps, from, to) : 0n);
  if (vaultMath.fullyPaid(o.margin, o.openFee, 0n, o.shares, entryPrice)) {
    const held = vaultMath.closeAmounts(o.margin, o.shares, entryPrice, PRICE_SCALE, fee(o.notional, now, close), BigInt(p.profitFeeBps), BigInt(p.protocolShareBps));
    return { payout: held.toTrader, cutTo1x: false };
  }
  const feeToCut = fee(o.notional, now, cutAt);
  const first = payoutAfterCut(o, entryPrice, p, { mark: at.mark, feeToCut, feeAfterCut: 0n });
  const notionalKept = (o.notional * first.sharesKept) / o.shares;
  const from = cutAt > now ? cutAt : now;
  return { payout: payoutAfterCut(o, entryPrice, p, { mark: at.mark, feeToCut, feeAfterCut: fee(notionalKept, from, close) }).payout, cutTo1x: true };
}
