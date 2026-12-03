import { dur, lev, pct, stamp, usdc, type Facts } from "../facts";
import { note, ol, p, table, type TopicBody } from "../model";

export function overview(f: Facts): TopicBody {
  const P = f.cfg.params;
  const steps = P.marginSteps.filter((s) => s.withinSecs > 0);
  const last = steps[steps.length - 1];
  return {
    intro: `Trade YES or NO on Kalshi event outcomes with up to ${lev(P.maxLeverageBps)} leverage on Solana devnet. Positions are margined and paid out in devnet test USDC, which has no value.`,
    sections: [
      {
        title: "How it works",
        blocks: [
          p(`Each market asks a yes-or-no question, such as whether BTC will be above a price at a given hour. A YES share pays 1 devnet test USDC if the answer is yes and nothing if it is no; a NO share pays the other way round. You buy shares at the current price with margin, and leverage lets that margin buy up to ${lev(P.maxLeverageBps)} its value in shares.`),
          p("The liquidity pool takes the other side of every position. It reserves what it could owe you when you open, keeps your losses and most of the fees, and pays your gains."),
          p("Prices come from Kalshi's order books. The price service signs a quote for each trade, and the vault program on Solana checks the quote, your margin and the pool's capacity before anything opens. Positions pay out from Kalshi's result."),
        ],
      },
      {
        title: "Your first position",
        blocks: [
          ol(
            "Choose **Use burner wallet**, which keeps a new key in this browser, or connect a Solana wallet set to devnet.",
            `In [Faucet](/faucet), claim 100, 500 or 1,000 devnet test USDC, up to ${usdc(P.faucetDailyLimit)} a wallet a day. You need no SOL: the fee sponsor pays every transaction fee and account rent.`,
            "In [Markets](/market), open a market and pick YES or NO. Enter your **Margin** and choose **Leverage**, then check the entry price, open fee, liquidation price and **Largest size now**.",
            `Press the open button, for example **Open 2x YES**, and approve in your wallet within ${dur(f.cfg.quoteTtlSecs)}, while the quote holds. If it lapses, press again for a new one.`,
            "Follow the position in [Portfolio](/portfolio): its mark, P&L, liquidation price and how far the price can move before it. **Add margin** or **Close** 25%, 50% or all of it until the market closes. After that it pays out on its own.",
          ),
        ],
      },
      {
        title: "Key numbers",
        blocks: [
          table(["", "Now"], [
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
