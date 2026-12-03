import { event, example, field, marketLink, side } from "../examples";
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
    intro: `A position buys YES or NO shares with margin and leverage. The vault fixes the entry price from a signed quote, reserves the most the pool could owe you, and charges a fee when you open, while you hold, and on profit.`,
    sections: [
      {
        title: "Shares and prices",
        blocks: [
          p("Every listed market has two sides. A YES share pays 1 devnet test USDC if the event happens and nothing if it does not; a NO share pays the reverse. Prices sit between 0¢ and 100¢, so a YES share at 67¢ costs 0.67 and returns 1 if YES wins."),
          p(`Everything on a position is priced on its own side: a NO position's entry price, mark and liquidation price are NO prices. New positions open only at prices from ${priceRange}.`),
        ],
      },
      {
        title: "Position math",
        blocks: [
          p("You choose the margin you put in and a leverage. The vault works out the rest when the position opens:"),
          math(
            "notional    = margin in × leverage",
            `open fee    = notional × ${pct(P.openFeeBps)}`,
            "margin      = margin in − open fee",
            "shares      = notional ÷ entry price",
            "max payout  = shares × (1 − entry price)",
          ),
          p("Max payout is the most the pool can lose to the position: what the shares pay if your side wins, less the notional paid for them. The pool reserves it when the position opens and releases it when the position ends. Amounts have six decimals, and rounding favours the pool: notional and shares round down, fees and max payout round up."),
          p(`A real devnet position, ${addrLink(example("flat").position!)}: ${usdc(field(flatOpen, "marginIn"))} devnet test USDC at ${lev(Number(field(flatOpen, "leverageBps")))} on ${side(flatOpen)} at ${cents(field(flatOpen, "entryPrice"))} in ${marketLink("flat")}, opened in ${txLink(flatOpen.signature)}.`),
          table(["", "Devnet test USDC"], [
            ["Notional", exact(field(flatOpen, "notional"))],
            ["Open fee", exact(field(flatOpen, "openFee"))],
            ["Margin", exact(field(flatOpen, "margin"))],
            ["Shares", exact(field(flatOpen, "shares"))],
            ["Max payout", exact(field(flatOpen, "maxPayout"))],
          ], { align: ["l", "r"] }),
          p(`It closed ${held} seconds later at the same price in ${txLink(flatClose.signature)}. The P&L was zero, the holding fee ${exact(field(flatClose, "holdingFee"))}, and ${exact(field(flatClose, "toTrader"))} came back: the ${usdc(field(flatOpen, "marginIn"))} put in, less both fees.`),
        ],
      },
      {
        title: "Leverage limits",
        blocks: [
          p(`Leverage runs from 1× to ${lev(P.maxLeverageBps)}. To open, the margin you put in has to cover the entry margin the vault requires at that moment, so the highest leverage is 1 ÷ the requirement. The base requirement is ${pct(P.entryMarginBps)} and rises as the market's close approaches:`),
          table(["Time to the market's close", "Entry margin", "Highest leverage"], [
            [`${dur(steps[0]?.withinSecs ?? 0)} or more`, pct(P.entryMarginBps), capped(P.entryMarginBps)],
            ...steps.map((s) => [`Under ${dur(s.withinSecs)}`, pct(s.marginBps), capped(s.marginBps)]),
          ], { align: ["l", "r", "r"] }),
          p(`The requirement also rises as a market fills. A market can reserve at most ${pct(P.marketCapBps)} of the pool's assets. Once its reserved payouts, counting the new position, pass ${pct(P.oiMarginStartBps)} of that cap, up to ${pct(P.oiMarginAddonBps)} more is added in proportion:`),
          math(
            "used      = market reserved after this open ÷ market cap",
            `add-on    = ${pct(P.oiMarginAddonBps)} × (used − ${pct(P.oiMarginStartBps)}) ÷ (100% − ${pct(P.oiMarginStartBps)})     when used > ${pct(P.oiMarginStartBps)}`,
            "required  = time-based margin + add-on, at most 100%",
          ),
          p(`Two more checks apply to every open: the margin left after the open fee must be above the ${pct(P.maintMarginBps)} maintenance margin, and the position must not be liquidatable at its own entry price. The trade panel shows the highest step that passes all of them and names the limit that applies.`),
        ],
      },
      {
        title: "Quotes",
        blocks: [
          p(`Opening, closing and partly closing each use a quote signed by the price service: the execution price for your size, the largest size it covers, and an expiry ${dur(f.cfg.quoteTtlSecs)} after it is made. The vault rejects the trade if the price signer did not sign it, if it has expired, if its price is older than ${dur(P.maxPriceAgeSecs)}, or if the trade is larger than the quoted size.`),
          p("An open quote also names the new position's account, whose address includes a nonce higher than your last, so it can be used once. How the execution price is set from the order book is on [Oracle and pricing](/docs/pricing#execution-price)."),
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
          p(`The open fee, holding fees and liquidation penalties go to the pool. Of each profit fee, ${pct(P.protocolShareBps)} goes to the protocol treasury and the rest to the pool. The insurance fund then takes ${pct(P.insuranceFeeBps)} of the pool's fee income and ${pct(P.insurancePenaltyBps)} of each liquidation penalty. When a market is voided, the open fee and holding fees are refunded.`),
          p("When a position closes, the vault settles it like this:"),
          math(
            "gain        = shares × (exit price − entry price)",
            `profit fee  = gain × ${pct(P.profitFeeBps)}                        only when gain > 0`,
            "paid out    = margin + gain − profit fee − holding fee",
            "            = margin − loss − holding fee, at least 0     after a loss",
          ),
          p(`A real devnet position, ${addrLink(example("profit").position!)}: ${usdc(field(pOpen, "marginIn"))} at ${lev(Number(field(pOpen, "leverageBps")))} on ${side(pOpen)} at ${cents(field(pOpen, "entryPrice"))} in ${marketLink("profit")}, with ${usdc(field(pAdd, "amount"))} margin added later and a close at ${cents(field(pClose, "exitPrice"))}.`),
          table(["Step", "Devnet test USDC", "Transaction"], [
            [`Open fee on ${usdc(field(pOpen, "notional"))} notional`, exact(field(pOpen, "openFee")), txLink(pOpen.signature)],
            ["Holding fee collected when margin was added", exact(field(pAdd, "holdingFee")), txLink(pAdd.signature)],
            ["Margin after adding", exact(field(pAdd, "newMargin")), ""],
            ["Gain at close", signedExact(field(pClose, "pnl")), txLink(pClose.signature)],
            [`Profit fee, ${pct(P.profitFeeBps)} rounded up`, exact(field(pClose, "profitFee")), ""],
            [`To the treasury, ${pct(P.protocolShareBps)} of it rounded down`, exact(field(pClose, "toProtocol")), ""],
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
            ? `A position has to be held for ${dur(P.minHoldSecs)} before it can be closed; until then the button shows the seconds left.`
            : "There is no minimum holding time: a position can be closed as soon as it opens."),
          p("Two kinds of pause can stop trading. When the protocol is paused, new positions are refused, while closing, adding margin, settlement and the pool keep working. When a market has no live price, because its source is paused or its price is stale, nothing on it can be priced: closes and liquidations wait until prices return, and Portfolio says so on the position. Adding margin needs no price and still works."),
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
