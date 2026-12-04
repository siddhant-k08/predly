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
    intro: "An LP share gives you a stake in the pool that backs every trade. You earn part of the trading fees and take the other side of traders’ gains and losses.",
    sections: [
      {
        title: "How the pool works",
        blocks: [
          p("When a trader opens a position, the pool sets aside its maximum liability. That reserve limits how much LPs can withdraw while the position is open. Partial closes release part of the reserve."),
          p("Each row shows how the vault divides one type of fee."),
          table(["Income", "Pool", "Insurance fund", "Treasury"], [
            ["Open fee", pct(keepFee), pct(P.insuranceFeeBps), "—"],
            ["Holding fee", pct(keepFee), pct(P.insuranceFeeBps), "—"],
            ["Profit fee", pct(profitPool), pct(profitInsurance), pct(P.protocolShareBps)],
            ["Liquidation penalty", pct(10_000 - P.insurancePenaltyBps), pct(P.insurancePenaltyBps), "—"],
          ], { align: ["l", "r", "r", "r"] }),
          p(`One market can reserve up to ${pct(P.marketCapBps)} of LP assets.`),
        ],
      },
      {
        title: "Share price",
        blocks: [
          p("To quote a deposit or withdrawal, the price service values the pool as if all open positions closed at their marks. This valuation does not close any trades."),
          math(
            "pool value   = pool assets",
            "               + what closing every open position now would add or take away",
            "share price  = (pool value + 1) ÷ (LP shares + 1)",
          ),
          p("The valuation includes accrued fees and the insurance fund’s share. For a resolved market it uses the recorded result. For a void it assumes no trading gain or loss."),
          p("If a price is missing or stale, Earn flags the position. For a deposit, the calculation assumes the trader loses, which makes new LP shares more expensive. For a withdrawal, it assumes the trader wins, which reduces the amount the LP can take out."),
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
          p(`Open [Earn](/earn) to deposit or withdraw. The page refreshes its valuation every 10 seconds. It sends a minimum based on the displayed quote, with a 0.5% allowance. The service values the pool again before signing. The vault checks the minimum, its price band, the expiry and the maximum price age of ${dur(P.maxPriceAgeSecs)}.`),
          p("Earn shows both your share value and the amount available to withdraw. Free liquidity is LP assets minus outstanding payout reserves."),
          p(`A real deposit, ${txLink(dep.signature)} on ${when(dep.time)}: ${usdc(field(dep, "amount"))} devnet test USDC bought ${exact(field(dep, "shares"))} LP shares, a share price of ${price}.`),
        ],
      },
      {
        title: "Risks",
        blocks: [
          ul(
            "When traders win, the pool pays them and the share price falls. The pool's return is fees plus trader losses minus trader gains.",
            "An event can resolve at 0¢ or 100¢ before the operator finishes reducing leverage. Insurance covers a shortfall up to its available balance. The pool absorbs the rest.",
            "Reserved payouts cannot be withdrawn until their positions end, so a busy pool may let out less than you hold.",
          ),
          note(stamp(f)),
        ],
      },
    ],
  };
}
