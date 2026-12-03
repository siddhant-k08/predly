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
    intro: "Prices come from Kalshi's order books. The price service turns each book into a mark, prices every trade for its size, signs the quote, and writes marks on-chain when a liquidation or a market's closing needs them.",
    sections: [
      {
        title: "Source",
        blocks: [
          p("Every listed market is a Kalshi market. The price service reads each one's order book through Kalshi's public API every 3 s while the market is open on-chain, including its reduce-only phase. A Kalshi book holds bids on both sides, YES and NO."),
          p("Each side is priced from its own bids, so the YES and NO marks need not add up to 100¢. The other side's best bid sets this side's best ask: a NO bid at 40¢ is a YES ask at 60¢. A price's timestamp is the moment the service read the book."),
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
          p("The service publishes both numbers: `mark` is the smoothed one and `index` the raw one. The vault only ever uses `mark`."),
        ],
      },
      {
        title: "When a side takes new positions",
        blocks: [
          p("A side with a mark can be closed. To take new positions it also needs all of these, and the market card names the first one that fails:"),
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
          p("Opens take the higher of the two and closes the lower, so smoothing never prices a trade better than the book. An open is refused when your shares do not fit in the visible book, when they would sell more than " + discount + " below the best bid on average, or when the open price would pass " + (P.maxOpenPrice > 0 ? cents(P.maxOpenPrice) : "100¢") + ". The trade panel's **Largest size now** is the biggest notional that fits."),
        ],
      },
      {
        title: "Submitting a quote",
        blocks: [
          p(`A quote is good for ${ttl} from the book read it came from. When you submit the signed transaction, the service checks it again: the side's current price must still be within the larger of ${pct(c.slippageBps)} and 0.5¢ of the quoted price, or you are asked to request a new quote. Within that tolerance, the trade fills at the signed price.`),
          p(`The vault checks the quote's signature, its expiry and the age of its price, which may be up to ${dur(P.maxPriceAgeSecs)} old when the transaction lands.`),
        ],
      },
      {
        title: "Stale prices",
        blocks: [
          p(`A price older than ${ttl} is stale. While a market's price is stale the service signs no quotes for it, closes included, the trade panel and Portfolio say so, and the liquidator pauses on that market. It all resumes on its own once Kalshi answers again.`),
          p("While Kalshi stays silent for more than 5 minutes on a market still taking new positions, the price service reports a `live prices` problem on its health check. The pool's share price counts positions without a fresh price at their worst case for the pool."),
        ],
      },
      {
        title: "On-chain snapshots",
        blocks: [
          p("The vault does not fetch prices. Each market has a risk snapshot account holding its marks, index prices, price time and the source's status. The operator writes it as the first instruction of the transaction that uses it: a liquidation, a cut to 1×, freezing the closing marks, or recording the result. A snapshot cannot be older than the one it replaces, and once it holds a result it cannot change."),
          table(["Kalshi status", "Snapshot phase"], [
            ["`active`, `open`", "Open"],
            ["`initialized`, `unopened`", "Upcoming"],
            ["`finalized` or `settled`, result yes", "ResolvedYes"],
            ["`finalized` or `settled`, result no", "ResolvedNo"],
            ["`finalized` or `settled`, any other result", "Voided"],
            ["Any other status, such as `closed`", "Closed"],
          ], { align: ["l", "l"] }),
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
