import { event, example, field, marketLink, side } from "../examples";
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
    intro: "A market is listed from Kalshi, takes new positions until its reduce-only time, has its leveraged positions cut to 1× before it closes, and pays out from Kalshi's result.",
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
          p("Market sync checks a fixed list of Kalshi series every 5 minutes and keeps one or two markets open in each. In a series it takes the markets with the earliest close whose reduce-only time is still at least 15 minutes away, and picks the strike whose YES price is nearest 50¢. Both sides must pass the new-position checks on [Oracle and pricing](/docs/pricing#when-a-side-takes-new-positions), with prices between 10¢ and 90¢."),
          table(["Series", "Example market", "Reduce-only before close"], SERIES.map(([s, t, r]) => [`\`${s}\``, t, r]), { align: ["l", "l", "r"], caption: "The series listed on devnet, with real markets from 3 Dec 2026." }),
          p("Each market's close time is Kalshi's. Its address derives from `sha256(1 ‖ ticker)`, so a market is listed once."),
        ],
      },
      {
        title: "Reduce-only",
        blocks: [
          p("At the reduce-only time new positions stop. You can still add margin, close or partly close. If Kalshi moves a close earlier, the relayer moves reduce-only earlier by the same lead; it never moves later."),
          p("The liquidator then cuts every leveraged position that still has equity to 1× at the mark. It closes just enough shares that the margin pays for the rest in full, and realizes the P&L and fees on the shares it closes. A position with no equity left is liquidated instead."),
          p(`A 1× position can lose at most what was put in, so when the market resolves against it the pool has nothing to cover. [One real position](/docs/liquidation#one-position-from-open-to-settlement) was cut ${Number(field(cut, "ts")) - journey.source!.reduceOnlyTs} seconds after its market turned reduce-only, from ${exact(field(cut, "sharesBefore"))} shares to ${exact(field(cut, "sharesAfter"))}.`),
        ],
      },
      {
        title: "Closing snapshot",
        blocks: [
          p(`When Kalshi reports the market closed and some positions are still at risk, meaning not paid in full, the relayer writes a fresh snapshot and freezes its marks as the closing marks, in one transaction. For the next ${closing} only the operator processes those positions; after that anyone can.`),
          p("Each position at risk is cut to 1× at the closing mark if it has equity, or closed out at that mark if not. The holding fee stops at the freeze. A position still waiting for this cannot be settled."),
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
          p(`Anyone can settle a position. The relayer settles four per transaction every 15 s, and its health check reports settlement as overdue if positions are still open ${dur(P.settleWindowSecs)} after the result. The position account's rent goes back to whoever paid it: the fee sponsor, for positions opened in the app.`),
          p(`A real example, ${addrLink(win.position!)} in ${marketLink("win")}: ${usdc(field(wOpen, "marginIn"))} at ${lev(Number(field(wOpen, "leverageBps")))} on ${side(wOpen)}${side(wOpen) === "YES" ? `, ${win.source!.yes},` : ""} at ${cents(field(wOpen, "entryPrice"))}, opened in ${txLink(wOpen.signature)} and settled in ${txLink(wSettle.signature)}.`),
          table(["", "Devnet test USDC"], [
            ["Shares", exact(field(wOpen, "shares"))],
            ["Margin", exact(field(wOpen, "margin"))],
            [`Gain, shares × (100¢ − ${cents(field(wOpen, "entryPrice"))})`, signedExact(field(wSettle, "pnl"))],
            [`Profit fee, ${pct(P.profitFeeBps)}`, exact(field(wSettle, "profitFee"))],
            ["Holding fee", exact(field(wSettle, "holdingFee"))],
            ["Paid out", exact(field(wSettle, "payout"))],
          ], { align: ["l", "r"] }),
        ],
      },
      {
        title: "Voids",
        blocks: [
          p("A voided market refunds every position its margin, its open fee and the holding fees it paid, so nothing is won or lost."),
          p(`${addrLink(vd.position!)} put ${usdc(field(vOpen, "marginIn"))} on ${side(vOpen)} in ${marketLink("void")} at ${lev(Number(field(vOpen, "leverageBps")))}, opened in ${txLink(vOpen.signature)}. The market was voided on devnet, and settlement in ${txLink(vSettle.signature)} returned ${exact(field(vSettle, "payout"))}: margin ${exact(field(vOpen, "margin"))} plus the ${exact(field(vOpen, "openFee"))} open fee.`),
          note(stamp(f)),
        ],
      },
    ],
  };
}
