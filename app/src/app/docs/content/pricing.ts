import { cents, dur, pct, stamp, type Facts } from "../facts";
import { math, note, p, table, type TopicBody } from "../model";

export function pricing(f: Facts): TopicBody {
  const c = f.cfg;
  const P = c.params;
  const ref = `$${c.markNotionalUsd}`;
  const spread = cents(c.maxSpread * 1_000_000);
  const discount = cents(c.maxMarkDiscount * 1_000_000);
  const ttl = dur(c.quoteTtlSecs);
  return {
    intro: "The mark is the price used to value a position. The execution price is what you pay or receive for a particular trade. Both start with bids on Kalshi, and they can differ even on the same book.",
    sections: [
      {
        title: "Source",
        blocks: [
          p("The price service polls Kalshi while the market is active on-chain, including reduce-only trading. Each book contains separate YES and NO bids. The default polling interval is three seconds."),
          p("The best NO bid implies the best YES ask, and vice versa. The two marks can sum to less or more than 100¢ because each uses its own bid depth. The price timestamp records when the service read the book."),
        ],
      },
      {
        title: "Mark price",
        blocks: [
          p(`The mark for a side is the average price you would get selling ${ref} worth into that side's bids, best bid first:`),
          math(
            `raw mark  = ${ref} ÷ contracts it takes to raise ${ref}`,
            "mark      = median of the last 3 raw marks,",
            "            moving at most 5¢ per update and kept within 1¢ to 99¢",
          ),
          p(`If the bids cannot raise ${ref}, the side has no mark and cannot be traded. The median and the 5¢ step keep one odd book from moving every position at once. After a gap longer than ${ttl}, the next raw mark is taken as it is.`),
          p("In `/marks`, `index` is the raw price and `mark` is the guarded price used for risk. In `/markets`, the raw price is called `rawMark`."),
        ],
      },
      {
        title: "When a side takes new positions",
        blocks: [
          p("Opening a position requires enough bids for a mark and all of the checks below. Closing uses the exit quote and still requires a fresh, tradable side."),
          table(["Check", "Limit"], [
            ["Asks exist", "The other side has at least one bid"],
            ["Spread, best ask − best bid", `At most ${spread}`],
            ["Raw mark", P.maxOpenPrice > 0 ? `${cents(P.minOpenPrice)} to ${cents(P.maxOpenPrice)}` : "Strictly between 0¢ and 100¢"],
            [`Average price for ${ref}`, `At most ${discount} below the best bid`],
          ], { align: ["l", "l"] }),
        ],
      },
      {
        title: "Execution price",
        blocks: [
          p(`A quote prices your size by walking the same side's bids. Sizes up to ${ref} have no impact. Past that, the impact is how much lower the average sale price is for your size than for ${ref}. A close bigger than the visible book prices the shares past it at ${discount} below the worst bid.`),
          math(
            "open price   = higher of mark and raw mark + impact",
            "close price  = lower of mark and raw mark − impact",
          ),
          p(`The service rejects an open if the book cannot cover its size, if the average falls more than ${discount} below the best bid, or if the entry would exceed ${P.maxOpenPrice > 0 ? cents(P.maxOpenPrice) : "100¢"}. **Largest size now** shows the largest opening notional the current book supports.`),
        ],
      },
      {
        title: "Submitting a quote",
        blocks: [
          p(`At submit time, the book used for the quote must be at most ${ttl} old. The service also compares the current base price with the base at quote time. The tolerance is the larger of ${pct(c.slippageBps)} of the signed price and 0.5¢. If the checks pass, the signed execution price stands. A new quote requires another signature.`),
          p(`The vault checks the quote's signature, its expiry and the age of its price, which may be up to ${dur(P.maxPriceAgeSecs)} old when the transaction lands.`),
        ],
      },
      {
        title: "Stale prices",
        blocks: [
          p(`After ${ttl} without a fresh book, the price service stops signing opens and closes for that market. Liquidations also wait for fresh prices. The last number on a chart may therefore be a price you can no longer trade.`),
          p("After five minutes without a fresh price on a market accepting opens, the price service reports a `live prices` health problem. [LP valuation](/docs/liquidity#share-price) explains how the pool handles unpriced positions."),
        ],
      },
      {
        title: "On-chain snapshots",
        blocks: [
          p("The vault does not fetch prices. Each market has a risk snapshot account holding its marks, index prices, price time and the source's status. The operator writes it as the first instruction of the transaction that uses it: a liquidation, a cut to 1×, freezing the closing marks, or recording the result. A snapshot cannot be older than the one it replaces, and once it holds a result it cannot change."),
          table(["Kalshi status", "Snapshot phase"], [
            ["`active`, `open`", "Open"],
            ["`initialized`, `unopened`", "Upcoming"],
            ["`closed`, `determined`, `disputed`, `amended`", "Closed"],
            ["`finalized` or `settled`, result yes", "ResolvedYes"],
            ["`finalized` or `settled`, result no", "ResolvedNo"],
            ["`finalized` or `settled`, any other result", "Voided"],
            ["`inactive` or any other status", "Closed"],
          ], { align: ["l", "l"] }),
          p("For a halt or an unknown source status, the services suspend opens and the relayer waits for a recognized status. The Closed snapshot mapping alone does not close the on-chain market."),
          p("A result snapshot sets the winning side's mark to 100¢ and the losing side's to 0¢; a void sets both to 0¢."),
        ],
      },
      {
        title: "Price history",
        blocks: [
          p("Charts show the smoothed mark, saved at most every 15 s and kept for 8,000 points; the default view is 24 h. When a market is first tracked, the 12 hours before are filled from Kalshi's 1-minute candles: YES from the closing best bid, NO from 100¢ minus the closing best YES ask."),
          note(stamp(f)),
        ],
      },
    ],
  };
}
