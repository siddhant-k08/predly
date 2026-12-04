import { event, example, field, marketLink, PARAMS_THEN, side } from "../examples";
import { addrLink, cents, dur, exact, lev, pct, signedExact, stamp, txLink, usdc, type Facts } from "../facts";
import { figure, math, note, p, table, type TopicBody } from "../model";

const SERIES: [string, string, string][] = [
  ["KXBTCD", "BTC price on Dec 3, 2026 at 6am EST?", "5 min"],
  ["KXETHD", "ETH price on Dec 3, 2026 at 7am EST?", "5 min"],
  ["KXSOLD", "SOL price on Dec 3, 2026 at 8am EST?", "5 min"],
  ["KXBTCMAXMON", "How high will BTC get in December?", "24 h"],
  ["KXBTCMINMON", "How low will BTC get in December?", "24 h"],
  ["KXETHMINMON", "How low will ETH get in December?", "24 h"],
  ["KXCPIYOY", "CPI YoY in November", "24 h"],
  ["KXAAAGASM", "Gas prices in the US in Dec 2026?", "24 h"],
];

export function lifecycle(f: Facts): TopicBody {
  const P = f.cfg.params;
  const win = example("win");
  const wOpen = event("win", "PositionOpened");
  const wSettle = event("win", "PositionSettled");
  const vd = example("void");
  const vOpen = event("void", "PositionOpened");
  const vSettle = event("void", "PositionSettled");
  const closing = dur(P.closingWindowSecs);
  const journey = example("journey");
  const cut = event("journey", "PositionDeleveraged");
  return {
    intro: "A market has two deadlines to watch. Reduce-only is the last chance to open a position. Once trading closes, any remaining shares follow the closing and settlement rules below.",
    sections: [
      {
        title: "Phases",
        blocks: [
          figure("lifecycle"),
          table(["Phase", "Begins", "New positions", "Close or add margin", "Risk handling"], [
            ["Active", "When the market is listed", "Yes", "Yes", "Liquidation"],
            ["Reduce-only", "At the market's reduce-only time", "No", "Yes", "Positions with equity are cut to 1×; the rest are liquidated"],
            ["Closed", "When Kalshi closes the market", "No", "No", `Positions still at risk are processed at the closing marks`],
            ["Settling", "When the result is recorded", "No", "No", "Positions are paid out"],
            ["Settled", "When the last position is paid out", "No", "No", "None left"],
            ["Voided", "When the result is a void", "No", "No", "Positions are refunded"],
          ], { align: ["l", "l", "l", "l", "l"] }),
        ],
      },
      {
        title: "Listing",
        blocks: [
          p("Every five minutes, market sync looks for the earliest event in each configured Kalshi series with at least 15 minutes of trading left before reduce-only. It favors strikes near 50¢ and requires both sides to qualify for an open between 10¢ and 90¢. See [pricing checks](/docs/pricing#when-a-side-takes-new-positions)."),
          table(["Series", "Example market", "Reduce-only before close"], SERIES.map(([s, t, r]) => [`\`${s}\``, t, r]), { align: ["l", "l", "r"], caption: "The series listed on devnet, with real markets from 3 Dec 2026." }),
          p("Each market's close time is Kalshi's. Its address derives from `sha256(1 ‖ ticker)`, so a market is listed once."),
        ],
      },
      {
        title: "Reduce-only",
        blocks: [
          p("You can still close, reduce or add margin during reduce-only trading. An earlier source close can bring the cutoff forward. The relayer cannot push it back."),
          p("The liquidator then cuts every leveraged position that still has equity to 1× at the mark. It closes just enough shares that the margin pays for the rest in full, and realizes the P&L and fees on the shares it closes. A position with no equity left is liquidated instead."),
          p(`[This devnet position](/docs/liquidation#one-position-from-open-to-settlement) went from ${exact(field(cut, "sharesBefore"))} shares to ${exact(field(cut, "sharesAfter"))} shares ${Number(field(cut, "ts")) - journey.source!.reduceOnlyTs} seconds into reduce-only trading. The remaining shares were fully paid.`),
        ],
      },
      {
        title: "Closing snapshot",
        blocks: [
          p(`When Kalshi reports the market closed and some positions are still at risk, meaning not paid in full, the relayer writes a fresh snapshot and freezes its marks as the closing marks, in one transaction. For the next ${closing} only the operator processes those positions; after that anyone can.`),
          p("With a frozen mark, a position with equity left is cut to 1×. A position with no equity closes at that mark. Holding fees stop at the freeze, and an at-risk position must finish this step before settlement."),
          p("If the result arrives first, the relayer tries to freeze the latest usable pre-result snapshot. If none is available, outstanding positions can settle at the binary result. An outage across the close can therefore change the payout."),
        ],
      },
      {
        title: "Resolution",
        blocks: [
          p("When Kalshi finalizes the market, the relayer writes the result into the snapshot and records it in the same transaction, closing the market first if it is still open. A YES result pays YES shares, a NO result pays NO shares, and any other result is a void. A market with no open positions goes straight to Settled."),
        ],
      },
      {
        title: "Settlement",
        blocks: [
          p("Settlement pays each position out. Winning shares are worth 1 devnet test USDC each and losing shares nothing; the profit fee applies to the gain, and the holding fee runs until the result was recorded."),
          math(
            "won:   paid out = margin + shares × (1 − entry price) − profit fee − holding fee",
            "lost:  paid out = margin − shares × entry price − holding fee, at least 0",
          ),
          p(`Anyone can submit settlement. The relayer normally tries every 15 seconds in batches of up to four positions. It reports a late settlement if positions remain open ${dur(P.settleWindowSecs)} after resolution. Closing a position account returns its rent to the original payer, usually the app’s sponsor.`),
          p(`${addrLink(win.position!)} opened in ${marketLink("win")} with ${usdc(field(wOpen, "marginIn"))} at ${lev(Number(field(wOpen, "leverageBps")))} on ${side(wOpen)}. Entry was ${cents(field(wOpen, "entryPrice"))}. Compare the opening record ${txLink(wOpen.signature)} with the settlement ${txLink(wSettle.signature)}.`),
          table(["", "Devnet test USDC"], [
            ["Shares", exact(field(wOpen, "shares"))],
            ["Margin", exact(field(wOpen, "margin"))],
            [`Gain, shares × (100¢ − ${cents(field(wOpen, "entryPrice"))})`, signedExact(field(wSettle, "pnl"))],
            [`Profit fee, ${pct(PARAMS_THEN.profitFeeBps)}`, exact(field(wSettle, "profitFee"))],
            ["Holding fee", exact(field(wSettle, "holdingFee"))],
            ["Paid out", exact(field(wSettle, "payout"))],
          ], { align: ["l", "r"] }),
        ],
      },
      {
        title: "Voids",
        blocks: [
          p("A void returns the margin still in the position plus refundable opening and previously collected holding fees. The vault caps the fee refund at the funds available after protecting other positions’ reserves. Earlier closes and liquidations still stand."),
          p(`${addrLink(vd.position!)} put ${usdc(field(vOpen, "marginIn"))} on ${side(vOpen)} in ${marketLink("void")} at ${lev(Number(field(vOpen, "leverageBps")))}, opened in ${txLink(vOpen.signature)}. The market was voided on devnet, and settlement in ${txLink(vSettle.signature)} returned ${exact(field(vSettle, "payout"))}: margin ${exact(field(vOpen, "margin"))} plus the ${exact(field(vOpen, "openFee"))} open fee.`),
          note(stamp(f)),
        ],
      },
    ],
  };
}
