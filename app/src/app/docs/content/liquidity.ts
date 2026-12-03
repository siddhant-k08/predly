import { event, field } from "../examples";
import { dur, exact, pct, stamp, txLink, usdc, when, type Facts } from "../facts";
import { math, note, p, table, ul, type TopicBody } from "../model";

export function liquidity(f: Facts): TopicBody {
  const P = f.cfg.params;
  const keepFee = 10_000 - P.insuranceFeeBps;
  const profitPool = ((10_000 - P.protocolShareBps) * (10_000 - P.insuranceFeeBps)) / 10_000;
  const profitInsurance = ((10_000 - P.protocolShareBps) * P.insuranceFeeBps) / 10_000;
  const dep = event("deposit", "LpDeposited");
  const price = (Number(field(dep, "amount")) / Number(field(dep, "shares"))).toFixed(6);
  return {
    intro: "Liquidity providers deposit devnet test USDC into one pool that takes the other side of every position. The pool collects trader losses and fees and pays trader gains.",
    sections: [
      {
        title: "How the pool works",
        blocks: [
          p("Every position trades against the pool. When a position opens, the pool reserves its max payout, the most the trader could win, and holds it until the position ends. A trader's losses stay in the pool and their gains are paid from it."),
          p("The pool also keeps most of the fees:"),
          table(["Income", "Pool", "Insurance fund", "Treasury"], [
            ["Open fee", pct(keepFee), pct(P.insuranceFeeBps), "—"],
            ["Holding fee", pct(keepFee), pct(P.insuranceFeeBps), "—"],
            ["Profit fee", pct(profitPool), pct(profitInsurance), pct(P.protocolShareBps)],
            ["Liquidation penalty", pct(10_000 - P.insurancePenaltyBps), pct(P.insurancePenaltyBps), "—"],
          ], { align: ["l", "r", "r", "r"] }),
          p("Each market can reserve at most " + pct(P.marketCapBps) + " of the pool's assets, so no single market can tie up much of it."),
        ],
      },
      {
        title: "Share price",
        blocks: [
          p("An LP share is a claim on the pool's value, which moves with every open position. The price service values it, and signs the share price each deposit or withdrawal uses:"),
          math(
            "pool value   = pool assets",
            "               + what closing every open position now would add or take away",
            "share price  = (pool value + 1) ÷ (LP shares + 1)",
          ),
          p("Each open position is closed at its live mark, after its fees and the insurance fund's share. A resolved market uses its result and a voided one counts as no gain or loss. A position without a fresh mark counts against whoever is moving money: as a total trader loss for a deposit, which raises the price of new shares, and as a full trader win for a withdrawal, which lowers what shares fetch. Earn warns when any position is priced this way."),
          p("The vault accepts a signed price only within a band set by its own books:"),
          math(
            "lowest   = (pool assets − reserved payouts + 1) ÷ (LP shares + 1)",
            "highest  = (pool assets + traders' margin + 1) ÷ (LP shares + 1)",
          ),
          p("The lowest price is what shares would be worth if every open position won its max payout, the highest if every trader lost all their margin. The 1 devnet test USDC and 1 share are virtual: they give an empty pool a price and stop the first deposit from setting it."),
        ],
      },
      {
        title: "Deposits and withdrawals",
        blocks: [
          p(`In Earn, enter an amount under **Deposit** or **Withdraw**. The page refreshes the pool's valuation every 10 s; when you confirm, the price service values the pool again, signs that share price, and sets the least you accept: the quoted shares or USDC minus 0.5%. The vault refuses the transaction if the price is outside its band, if the quote has expired or its price is older than ${dur(P.maxPriceAgeSecs)}, or if you would get less than that minimum.`),
          p("Only free liquidity can leave the pool: its assets minus the payouts reserved for open positions. Earn shows both. Reserved funds return as positions close or settle."),
          p(`A real deposit, ${txLink(dep.signature)} on ${when(dep.time)}: ${usdc(field(dep, "amount"))} devnet test USDC bought ${exact(field(dep, "shares"))} LP shares, a share price of ${price}.`),
        ],
      },
      {
        title: "Risks",
        blocks: [
          ul(
            "When traders win, the pool pays them and the share price falls. The pool's return is fees plus trader losses minus trader gains.",
            "A prediction market can jump from any price to 0¢ or 100¢ when it resolves. Higher entry margin near the close, reduce-only, cuts to 1× and the closing snapshot all exist to leave no leveraged position open at that moment. Losses beyond a trader's margin fall on the pool, minus what the insurance fund covers.",
            "Reserved payouts cannot be withdrawn until their positions end, so a busy pool may let out less than you hold.",
            "The pool holds devnet test USDC, which has no value.",
          ),
          note(stamp(f)),
        ],
      },
    ],
  };
}
