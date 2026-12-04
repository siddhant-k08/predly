import { dur, lev, pct, stamp, usdc, type Facts } from "../facts";
import { note, ol, p, table, type TopicBody } from "../model";

export function overview(f: Facts): TopicBody {
  const P = f.cfg.params;
  const steps = P.marginSteps.filter((s) => s.withinSecs > 0);
  const last = steps[steps.length - 1];
  return {
    intro: `Take a YES or NO position on Solana with up to ${lev(P.maxLeverageBps)} leverage. All balances and payouts use devnet test USDC, which has no monetary value.`,
    sections: [
      {
        title: "How it works",
        blocks: [
          p("You can close while a market is trading or hold through resolution. If you close early, your gain or loss depends on the price you get for your shares. At resolution, each winning share pays 1 devnet test USDC and each losing share pays zero."),
          p("Kalshi supplies the prices. The [liquidity pool](/docs/liquidity) takes the other side of the trade and reserves funds when you open. Leverage increases the number of shares your margin buys. It also means a price move against you can trigger [liquidation](/docs/liquidation) before the event ends."),
        ],
      },
      {
        title: "Your first position",
        blocks: [
          ol(
            "Connect a wallet set to Solana devnet, or choose **Use burner wallet** to keep a key in this browser.",
            `Claim 100, 500 or 1,000 devnet test USDC from the [faucet](/faucet). The daily limit is ${usdc(P.faucetDailyLimit)} per wallet. The app sponsors transaction fees and account rent.`,
            "Choose a side in [Markets](/market), enter your margin and select leverage. Check the execution price, fee, liquidation price and maximum size before opening.",
            `Sign the quoted trade in your wallet. If the price is more than ${dur(f.cfg.quoteTtlSecs)} old when you submit, request a fresh quote.`,
            "Open [Portfolio](/portfolio) to see your position. While trading is available, you can add margin or close 25%, 50% or all of your shares.",
          ),
        ],
      },
      {
        title: "Key numbers",
        blocks: [
          table(["Parameter", "Devnet setting"], [
            ["Leverage", `1× to ${lev(P.maxLeverageBps)}`],
            ["Entry margin", last ? `${pct(P.entryMarginBps)}, rising to ${pct(last.marginBps)} in the last ${dur(last.withinSecs)} before the close` : pct(P.entryMarginBps)],
            ["Maintenance margin", `${pct(P.maintMarginBps)} of the position's value`],
            ["Open fee", `${pct(P.openFeeBps)} of notional`],
            ["Holding fee", `${pct(P.holdingFeeBpsPerDay)} of notional a day`],
            ["Profit fee", `${pct(P.profitFeeBps)} of gains`],
            ["Quote lifetime", dur(f.cfg.quoteTtlSecs)],
            ["Faucet", `${usdc(P.faucetDailyLimit)} devnet test USDC a wallet a day`],
          ], { align: ["l", "l"] }),
          note(stamp(f)),
        ],
      },
    ],
  };
}
