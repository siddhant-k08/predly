import { event, example, field, marketLink, otherSide, PARAMS_THEN as THEN, side } from "../examples";
import { addrLink, cents, clock, day, dur, exact, lev, pct, signedExact, stamp, txLink, usdc, type Facts } from "../facts";
import { gain, lines as liqLines, partial } from "../formulas";
import { math, note, p, table, type TopicBody } from "../model";

export function liquidation(f: Facts): TopicBody {
  const P = f.cfg.params;
  const floorOn = P.liqFloor > 0 || P.liqFloorEntryBps > 0;
  const floorTerm = P.liqFloor > 0 ? `max(${cents(P.liqFloor)}, ${pct(P.liqFloorEntryBps)} × entry price)` : `${pct(P.liqFloorEntryBps)} × entry price`;
  const keeps = 100 - P.liqPenaltyBps / 100;
  const sameAsToday = (Object.keys(THEN) as (keyof typeof THEN)[]).every((k) => THEN[k] === P[k]);

  const jOpen = event("journey", "PositionOpened");
  const l1 = event("journey", "PositionLiquidated", 0);
  const l2 = event("journey", "PositionLiquidated", 1);
  const dl = event("journey", "PositionDeleveraged");
  const st = event("journey", "PositionSettled");
  const full = event("full", "PositionLiquidated");
  const entry = BigInt(field(jOpen, "entryPrice"));
  const s1 = BigInt(field(l1, "shares"));
  const m1 = BigInt(field(l1, "margin"));
  const fee1 = BigInt(field(l1, "holdingFee"));
  const mark1 = BigInt(field(l1, "markPrice"));
  const L1 = liqLines(m1, s1, entry, fee1, BigInt(THEN.maintMarginBps), BigInt(THEN.liqFloorEntryBps));
  const X1 = partial(m1, s1, entry, mark1, fee1, { maintBps: BigInt(THEN.maintMarginBps), buffer: L1.buffer, targetBps: BigInt(THEN.liqTargetBps), penaltyBps: BigInt(THEN.liqPenaltyBps) });

  return {
    intro: "You can pick the winning side and still be liquidated before the result. The liquidator checks whether your remaining equity covers the risk at the current mark. Adding margin gives the position more room.",
    sections: [
      {
        title: "Equity",
        blocks: [
          math(
            "P&L     = shares × (mark − entry price)",
            "equity  = margin + P&L − holding fee accrued since it was last collected",
            "value   = shares × mark",
          ),
          p("The vault exempts a fully paid position from liquidation. It checks whether margin plus opening and previously paid holding fees covers the original cost of the remaining shares. A 1× position meets this test at entry."),
        ],
      },
      {
        title: "Liquidation price",
        blocks: [
          p(`The bankruptcy price is the mark at which the position’s equity reaches zero. Liquidation can happen sooner. ${floorOn ? "The higher of the maintenance and floor prices sets the trigger." : "The maintenance price sets the trigger."}`),
          math(
            "bankruptcy price   = entry price − (margin − accrued holding fee) ÷ shares",
            `maintenance line   = bankruptcy price ÷ (1 − ${pct(P.maintMarginBps)})        equity at ${pct(P.maintMarginBps)} of value`,
            ...(floorOn
              ? [`floor line         = bankruptcy price + min(${floorTerm}, bankruptcy price)`, "liquidation price  = the higher of the two lines"]
              : ["liquidation price  = maintenance line"]),
          ),
          ...(floorOn
            ? [p(`The maintenance line keeps equity above ${pct(P.maintMarginBps)} of the position's value. At low prices that value is small, so the floor line keeps a buffer of ${floorTerm} above the bankruptcy price instead.`)]
            : []),
          p(`Portfolio shows the trigger for the side you hold. Holding fees move it up as they accrue. Adding margin moves it down. Only the operator can submit a liquidation, and the vault requires a snapshot no older than ${dur(P.maxPriceAgeSecs)}.`),
        ],
      },
      {
        title: "Partial liquidation",
        blocks: [
          P.liqPartial
            ? p(`When a liquidatable position is worth at least ${usdc(P.liqMinPartialValue)} devnet test USDC and still has equity, the liquidator closes just enough shares at the mark to lift the rest to ${pct(P.liqTargetBps)} ÷ ${pct(P.maintMarginBps)} of the liquidation line, per share. If that would leave fewer than ${pct(P.liqMinRemainingBps)} of the shares, or the rest would still be liquidatable, the whole position is liquidated.`)
            : p("Partial liquidation is turned off: a liquidatable position is always closed in full."),
          math(
            `line per share  = max(${pct(P.maintMarginBps)} × mark, min(floor buffer, mark ÷ 2))`,
            `target equity   = shares × line × ${pct(P.liqTargetBps)} ÷ ${pct(P.maintMarginBps)}`,
            `shares closed   = shares × (target − equity) ÷ (target − ${pct(P.liqPenaltyBps)} × equity)`,
            `penalty         = ${pct(P.liqPenaltyBps)} × equity × shares closed ÷ shares`,
          ),
          p(`The vault settles P&L and accrued holding fees on the liquidation. The penalty comes out of margin. Insurance receives ${pct(P.insurancePenaltyBps)} of the penalty and the pool keeps the rest. The remaining shares retain their entry price.`),
        ],
      },
      {
        title: "Full liquidation",
        blocks: [
          p(`A full liquidation closes the position at the mark. Of what is left after P&L and fees, ${pct(P.liqPenaltyBps)} goes to the pool as the penalty and ${keeps}% comes back to you. If nothing is left, the loss beyond what you paid in is a shortfall: the insurance fund repays it to the pool, up to the fund's balance.`),
          p(`${addrLink(example("full").position!)} held ${exact(field(full, "shares"))} ${side(full)} shares in ${marketLink("full")}. Entry was ${cents(field(full, "entryPrice"))}. At a mark of ${cents(field(full, "markPrice"))}, equity was ${exact(field(full, "equity"))}. The vault charged ${exact(field(full, "penalty"))} and returned ${exact(field(full, "returned"))}. The effective exit was ${cents(field(full, "closePrice"))} after the penalty per share. See ${txLink(full.signature)}.`),
        ],
      },
      {
        title: "One position from open to settlement",
        blocks: [
          p(`On ${day(jOpen.time)}, a trader opened ${addrLink(example("journey").position!)} with ${usdc(field(jOpen, "marginIn"))} devnet test USDC at ${lev(Number(field(jOpen, "leverageBps")))} on ${side(jOpen)} in ${marketLink("journey")}. Entry was ${cents(field(jOpen, "entryPrice"))}. The position survived two liquidations before the market closed.`),
          p(`The table follows the vault events in order. ${sameAsToday ? "The risk settings matched the configuration shown on this page." : `At the time, maintenance was ${pct(THEN.maintMarginBps)}, the floor was ${pct(THEN.liqFloorEntryBps)} of entry, the target was ${pct(THEN.liqTargetBps)}, and the penalty was ${pct(THEN.liqPenaltyBps)}.`}`),
          table(["UTC", "What happened", "Mark", "Shares left", "Margin left", "Transaction"], [
            [clock(jOpen.time), `Opened: notional ${usdc(field(jOpen, "notional"))}, open fee ${exact(field(jOpen, "openFee"))}`, cents(field(jOpen, "entryPrice")), exact(field(jOpen, "shares")), exact(field(jOpen, "margin")), txLink(jOpen.signature)],
            [clock(l1.time), `Partly liquidated: ${exact(field(l1, "sharesClosed"))} shares closed, penalty ${exact(field(l1, "penalty"))}`, cents(field(l1, "markPrice")), exact(field(l1, "sharesAfter")), exact(field(l1, "marginAfter")), txLink(l1.signature)],
            [clock(l2.time), `Partly liquidated again: ${exact(field(l2, "sharesClosed"))} closed, penalty ${exact(field(l2, "penalty"))}`, cents(field(l2, "markPrice")), exact(field(l2, "sharesAfter")), exact(field(l2, "marginAfter")), txLink(l2.signature)],
            [clock(dl.time), `Cut to 1× in the reduce-only phase: P&L ${signedExact(field(dl, "realizedPnl"))} realized`, cents(field(dl, "markPrice")), exact(field(dl, "sharesAfter")), exact(field(dl, "marginAfter")), txLink(dl.signature)],
            [clock(st.time), `Settled: ${otherSide(jOpen)} won, so the ${side(jOpen)} shares paid nothing. P&L ${signedExact(field(st, "pnl"))}, paid out ${exact(field(st, "payout"))}`, "0¢", "—", "—", txLink(st.signature)],
          ], { align: ["l", "l", "r", "r", "r", "l"] }),
          p("At the first liquidation, the floor set the trigger. The transaction amounts give the following calculation."),
          math(
            `bankruptcy price  = ${cents(entry)} − (${exact(m1)} − ${exact(fee1)}) ÷ ${exact(s1)} = ${cents(L1.bankruptcy)}`,
            `maintenance line  = ${cents(L1.bankruptcy)} ÷ (1 − ${pct(THEN.maintMarginBps)}) = ${cents(L1.maintenanceLine)}`,
            `floor line        = ${cents(L1.bankruptcy)} + min(${pct(THEN.liqFloorEntryBps)} × ${cents(entry)}, ${cents(L1.bankruptcy)}) = ${cents(L1.floorLine)}`,
            `the mark, ${cents(mark1)}, is at or below the higher line, ${cents(L1.floorLine)}: liquidatable`,
            `equity            = ${exact(m1)} − ${exact(-gain(s1, entry, mark1))} − ${exact(fee1)} = ${exact(X1.equity)}`,
            `line per share    = max(${pct(THEN.maintMarginBps)} × ${cents(mark1)}, min(${cents(L1.buffer)}, ${cents(mark1 / 2n)})) = ${cents(X1.line)}`,
            `target equity     = ${exact(s1)} × ${cents(X1.line)} × ${pct(THEN.liqTargetBps)} ÷ ${pct(THEN.maintMarginBps)} = ${exact(X1.target)}`,
            `shares closed     = ${exact(s1)} × (${exact(X1.target)} − ${exact(X1.equity)})`,
            `                      ÷ (${exact(X1.target)} − ${pct(THEN.liqPenaltyBps)} × ${exact(X1.equity)}) = ${exact(X1.sharesClosed)}`,
            `penalty           = ${pct(THEN.liqPenaltyBps)} × ${exact(X1.equity)} × ${exact(X1.sharesClosed)} ÷ ${exact(s1)} = ${exact(X1.penalty)}`,
          ),
          p("The second liquidation followed the same rule as the price kept falling. The deleverage and settlement are explained in [Market lifecycle](/docs/lifecycle#reduce-only)."),
        ],
      },
      {
        title: "Near a market's close",
        blocks: [
          p("As the close approaches, the [entry margin requirement](/docs/trading#leverage-limits) rises. During reduce-only trading the operator cuts underfunded positions with positive equity to 1×. It can liquidate positions with no equity. After a closing snapshot, [closing processing](/docs/lifecycle#closing-snapshot) uses the frozen marks."),
        ],
      },
      {
        title: "Insurance fund",
        blocks: [
          p(`The insurance fund is a separate token account. It receives ${pct(P.insuranceFeeBps)} of the pool's fee income (open fees, holding fees and the pool's part of profit fees) and ${pct(P.insurancePenaltyBps)} of every liquidation penalty. When a position's loss exceeds everything its trader paid in, the fund repays the difference to the pool, up to its balance, and the vault emits an \`InsuranceDrawn\` event.`),
          note(stamp(f)),
        ],
      },
    ],
  };
}
