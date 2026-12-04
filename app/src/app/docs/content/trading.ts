import { event, example, field, marketLink, PARAMS_THEN, side } from "../examples";
import { addrLink, cents, dur, exact, lev, pct, signedExact, stamp, txLink, usdc, type Facts } from "../facts";
import { math, note, p, table, type TopicBody } from "../model";

export function trading(f: Facts): TopicBody {
  const P = f.cfg.params;
  const flatOpen = event("flat", "PositionOpened");
  const flatClose = event("flat", "PositionClosed");
  const held = Number(field(flatClose, "ts")) - Number(field(flatOpen, "ts"));
  const pOpen = event("profit", "PositionOpened");
  const pAdd = event("profit", "MarginAdded");
  const pClose = event("profit", "PositionClosed");
  const steps = P.marginSteps.filter((s) => s.withinSecs > 0);
  const capped = (marginBps: number) => lev(Math.min(Math.floor(100_000_000 / marginBps), P.maxLeverageBps));
  const priceRange = P.maxOpenPrice > 0 ? `${cents(P.minOpenPrice)} to ${cents(P.maxOpenPrice)}` : "any price strictly between 0¢ and 100¢";

  return {
    intro: "Your margin buys exposure to one side of a market. When you close, your payout depends on how far that side moved, how many shares you close and the fees you owe.",
    sections: [
      {
        title: "Shares and prices",
        blocks: [
          p("YES and NO shares have opposite payouts at resolution. Before resolution you can sell either side at its quoted exit price."),
          p(`For a NO position, read the NO mark when comparing entry, exit and liquidation prices. The current range for opening either side is ${priceRange}.`),
        ],
      },
      {
        title: "Position math",
        blocks: [
          p("At entry, leverage determines the notional value of your trade. The opening fee comes out of your margin."),
          math(
            "notional    = margin in × leverage",
            `open fee    = notional × ${pct(P.openFeeBps)}`,
            "margin      = margin in − open fee",
            "shares      = notional ÷ entry price",
            "max payout  = shares × (1 − entry price)",
          ),
          p("Max payout is the pool’s maximum liability before fees. Your remaining margin is accounted for separately. Notional and shares round down to six decimals. The opening fee and reserve round up."),
          p(`${addrLink(example("flat").position!)} opened with ${usdc(field(flatOpen, "marginIn"))} devnet test USDC at ${lev(Number(field(flatOpen, "leverageBps")))} on ${side(flatOpen)} in ${marketLink("flat")}. The entry price was ${cents(field(flatOpen, "entryPrice"))}. See ${txLink(flatOpen.signature)}.`),
          table(["At entry", "Amount"], [
            ["Notional", exact(field(flatOpen, "notional"))],
            ["Open fee", exact(field(flatOpen, "openFee"))],
            ["Margin", exact(field(flatOpen, "margin"))],
            ["Shares (contracts)", exact(field(flatOpen, "shares"))],
            ["Max payout", exact(field(flatOpen, "maxPayout"))],
          ], { align: ["l", "r"] }),
          p(`The trader closed at the entry price ${held} seconds later. The price gain was zero. After the opening fee and ${exact(field(flatClose, "holdingFee"))} in holding costs, the wallet received ${exact(field(flatClose, "toTrader"))}. See ${txLink(flatClose.signature)}.`),
        ],
      },
      {
        title: "Leverage limits",
        blocks: [
          p(`The maximum leverage is ${lev(P.maxLeverageBps)}, but the limit for a particular trade depends on entry margin. With more time left, the base requirement is ${pct(P.entryMarginBps)}. It rises as the market approaches its close.`),
          table(["Time to the market's close", "Entry margin", "Highest leverage"], [
            [`${dur(steps[0]?.withinSecs ?? 0)} or more`, pct(P.entryMarginBps), capped(P.entryMarginBps)],
            ...steps.map((s) => [`Under ${dur(s.withinSecs)}`, pct(s.marginBps), capped(s.marginBps)]),
          ], { align: ["l", "r", "r"] }),
          p(`An open can also raise the margin requirement by consuming more of the market’s reserves. The market cap is ${pct(P.marketCapBps)} of LP assets. Above ${pct(P.oiMarginStartBps)} of that cap, the vault adds a proportional margin charge of up to ${pct(P.oiMarginAddonBps)}.`),
          math(
            "used      = market reserved after this open ÷ market cap",
            `add-on    = ${pct(P.oiMarginAddonBps)} × (used − ${pct(P.oiMarginStartBps)}) ÷ (100% − ${pct(P.oiMarginStartBps)})     when used > ${pct(P.oiMarginStartBps)}`,
            "required  = time-based margin + add-on, at most 100%",
          ),
          p(`The vault also checks the position after deducting the open fee. The remaining margin must clear maintenance (${pct(P.maintMarginBps)}) and the position must clear the liquidation floor at entry. The trade panel shows the highest leverage step that passes.`),
        ],
      },
      {
        title: "Quotes",
        blocks: [
          p(`For an open, close or partial close, the price service signs the execution price, maximum size and expiry. A quote expires ${dur(f.cfg.quoteTtlSecs)} after issue. An older book can shorten the time available to submit. The vault also enforces a maximum price age of ${dur(P.maxPriceAgeSecs)} at execution.`),
          p("The open quote names a position address derived with a new trader nonce. Once the vault accepts that open, the quote cannot open another position. See [execution price](/docs/pricing#execution-price) for the size adjustment."),
        ],
      },
      {
        title: "Fees",
        blocks: [
          table(["Fee", "Rate", "Charged on", "Collected"], [
            ["Open fee", pct(P.openFeeBps), "Notional", "At open, out of the margin you put in"],
            ["Holding fee", `${pct(P.holdingFeeBpsPerDay)} a day`, "Notional, per second held", "Whenever the position changes: adding margin, a close or partial close, liquidation, deleverage or settlement"],
            ["Profit fee", pct(P.profitFeeBps), "Gains", "When a close, partial close, liquidation, deleverage or settlement realizes a gain"],
            ["Liquidation penalty", pct(P.liqPenaltyBps), "Equity in the liquidated shares", "At liquidation; see [Margin and liquidation](/docs/liquidation#partial-liquidation)"],
          ], { align: ["l", "r", "l", "l"] }),
          p(`The treasury receives ${pct(P.protocolShareBps)} of the profit fee. The pool receives the rest, plus opening fees, holding fees and liquidation penalties. Of those receipts, ${pct(P.insuranceFeeBps)} of fee income and ${pct(P.insurancePenaltyBps)} of penalties go to insurance. See [void refunds](/docs/lifecycle#voids) for how fees are treated on a void.`),
          p("The profit fee applies to a positive price gain before holding costs. A position can owe a profit fee even if its net return after all costs is negative."),
          math(
            "gain        = shares × (exit price − entry price)",
            `profit fee  = gain × ${pct(P.profitFeeBps)}                        only when gain > 0`,
            "paid out    = margin + gain − profit fee − holding fee",
            "            = margin − loss − holding fee, at least 0     after a loss",
          ),
          p(`In ${marketLink("profit")}, ${addrLink(example("profit").position!)} opened a ${lev(Number(field(pOpen, "leverageBps")))} ${side(pOpen)} position at ${cents(field(pOpen, "entryPrice"))} with ${usdc(field(pOpen, "marginIn"))} in margin. The trader added ${usdc(field(pAdd, "amount"))} and later closed at ${cents(field(pClose, "exitPrice"))}. The amounts below come from the three transaction records.`),
          table(["Step", "Devnet test USDC", "Transaction"], [
            [`Open fee on ${usdc(field(pOpen, "notional"))} notional`, exact(field(pOpen, "openFee")), txLink(pOpen.signature)],
            ["Holding fee collected when margin was added", exact(field(pAdd, "holdingFee")), txLink(pAdd.signature)],
            ["Margin after adding", exact(field(pAdd, "newMargin")), ""],
            ["Gain at close", signedExact(field(pClose, "pnl")), txLink(pClose.signature)],
            [`Profit fee, ${pct(PARAMS_THEN.profitFeeBps)} rounded up`, exact(field(pClose, "profitFee")), ""],
            [`Treasury share, ${pct(PARAMS_THEN.protocolShareBps)} of the profit fee, rounded down`, exact(field(pClose, "toProtocol")), ""],
            ["Holding fee since adding margin", exact(field(pClose, "holdingFee")), ""],
            ["Paid out", exact(field(pClose, "toTrader")), ""],
          ], { align: ["l", "r", "l"] }),
        ],
      },
      {
        title: "Managing a position",
        blocks: [
          p("Each open position in Portfolio has two controls. **Add margin** collects the holding fee accrued so far, then adds the amount, which lowers the liquidation price. **Close** takes 25%, 50% or all of the shares at a fresh quote."),
          p(`A partial close keeps the entry price on the shares left. The closed part takes its share of the margin, and at least ${usdc(P.minMargin)} devnet test USDC of margin has to stay; below that, close the whole position. A partial close whose loss would exceed its share of the margin is refused.`),
          p(P.minHoldSecs > 0
            ? `You can close after ${dur(P.minHoldSecs)}. Portfolio shows the remaining time.`
            : "The current minimum hold is zero. You can request a close immediately after opening."),
          p("A protocol pause blocks new positions. Closing and adding margin remain available under the vault rules. A stale or paused price source stops quote-dependent actions, including exits. The vault can accept additional margin without a price."),
        ],
      },
      {
        title: "Limits",
        blocks: [
          table(["Limit", "Value"], [
            ["Leverage", `1× to ${lev(P.maxLeverageBps)}`],
            ["Smallest margin to open", `${usdc(P.minMargin)} devnet test USDC`],
            ["Entry prices for new positions", priceRange],
            ["Reserved payouts per market", `${pct(P.marketCapBps)} of the pool's assets`],
            ["Reserved payouts per side of a market", P.sideCapBps > 0 ? `${pct(P.sideCapBps)} of the pool's assets` : "No separate limit"],
            ["Pool liquidity", "Free liquidity must cover the new position's max payout"],
            ["Quote expiry", dur(f.cfg.quoteTtlSecs)],
            ["Oldest price accepted", dur(P.maxPriceAgeSecs)],
          ], { align: ["l", "l"] }),
          note(stamp(f)),
        ],
      },
    ],
  };
}
