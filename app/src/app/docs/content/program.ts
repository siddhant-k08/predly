import idl from "@solpred/sdk/idl/vault.json";
import { addrLink, dur, lev, pct, stamp, usdc, type Facts } from "../facts";
import { note, p, table, type TopicBody } from "../model";

const USER_ERRORS: [string, string][] = [
  ["Paused", "Wait for trading to resume. Closing and adding margin still work."],
  ["MarketClosed", "The market has stopped taking this action. Opens stop at reduce-only; closes stop when the market closes."],
  ["StalePrice", "The quote's price was too old by the time the transaction landed. Request a new quote."],
  ["QuoteExpired", "Request a new quote and sign again."],
  ["QuoteSizeExceeded", "Quote again for the size you want, or trade less."],
  ["NonceReused", "This quote was already used or overtaken. Request a new one. A second partial close of one position needs a newer price, a few seconds later."],
  ["LeverageTooHigh", "Lower the leverage. The requirement rises near the close and as the market fills."],
  ["MarginTooLow", "Put in at least the minimum margin."],
  ["OpenWouldBeLiquidatable", "Lower the leverage."],
  ["OpenPriceOutOfRange", "The side is priced outside the range where new positions open."],
  ["ZeroShares", "Put in more margin."],
  ["InsufficientPoolLiquidity", "The pool cannot reserve this position's max payout. Trade smaller."],
  ["MarketCapExceeded", "This market's reserved payouts are at its cap. Trade smaller or pick another market."],
  ["SideCapExceeded", "This side's reserved payouts are at their cap. Trade smaller."],
  ["ReduceLeavesTooLittle", "Close the whole position instead."],
  ["PositionInsolvent", "This part of the position has lost more than its margin. Close all of it, or add margin first."],
  ["HoldTimeNotMet", "Wait until the minimum holding time has passed."],
  ["LpBelowMinimum", "The share price moved past your minimum. Quote again."],
  ["LpPriceOutOfBand", "The pool's books moved since the quote. Quote again."],
  ["FeesExceedMargin", "The holding fee owed is more than the margin plus this deposit. Add more, or close the position."],
  ["FaucetLimitExceeded", "A wallet's faucet allowance renews 24 hours after the first claim of its current window."],
];

function vaultError(name: string, action: string): [string, string, string] {
  const e = idl.errors.find((x) => x.name === name);
  if (!e) throw new Error(`the vault IDL has no error named ${name}`);
  return [String(e.code), e.msg, action];
}

export function program(f: Facts): TopicBody {
  const c = f.cfg;
  const P = c.params;
  return {
    intro: "Use the devnet addresses below to inspect the vault in an explorer. To build a transaction, match the instruction to its signer and derive the required accounts from the seeds listed here.",
    sections: [
      {
        title: "Deployment",
        blocks: [
          table(["Account", "Address"], [
            ["Vault program", addrLink(c.programId, c.programId)],
            ["Pool", addrLink(c.pool, c.pool)],
            ["Collateral vault", addrLink(c.vault, c.vault)],
            ["LP share mint", addrLink(c.lpMint, c.lpMint)],
            ["Devnet test USDC mint", addrLink(c.usdcMint, c.usdcMint)],
            ["Price signer", addrLink(c.priceSigner, c.priceSigner)],
            ["Operator", addrLink(c.operator, c.operator)],
            ["Fee sponsor", addrLink(c.sponsor, c.sponsor)],
            ["Admin", addrLink(P.admin, P.admin)],
            ["Treasury", addrLink(P.treasury, P.treasury)],
          ], { align: ["l", "l"] }),
          p(`These addresses belong to Solana ${c.cluster}. The program requires separate keys for signing prices and operating markets.`),
        ],
      },
      {
        title: "Instructions",
        blocks: [
          table(["Instruction", "Signed by", "What it does"], [
            ["`open_position`", "Trader; the fee sponsor pays", "Opens a position at a signed quote"],
            ["`add_margin`", "Trader", "Collects the accrued holding fee, then adds margin"],
            ["`reduce_position`", "Trader", "Closes some of a position's shares at a signed quote"],
            ["`close_position`", "Trader", "Closes the whole position at a signed quote"],
            ["`settle_position`", "Anyone", "Pays out a position after its market resolves or is voided"],
            ["`lp_deposit`", "Depositor; the fee sponsor pays", "Mints LP shares at a signed share price"],
            ["`lp_withdraw`", "LP", "Burns LP shares for USDC from free liquidity"],
            ["`faucet`", "Wallet; the fee sponsor pays", `Mints devnet test USDC, up to ${usdc(P.faucetDailyLimit)} a wallet in each 24 hours from its first claim`],
            ["`liquidate`", "Operator", "Partly or fully liquidates at the snapshot mark"],
            ["`deleverage_position`", "Operator", "Cuts a position to 1× in the reduce-only phase"],
            ["`create_market`", "Operator", "Lists a market with its close and reduce-only times and its risk tier"],
            ["`push_snapshot`", "Operator", "Writes a market's marks, index prices and source phase"],
            ["`move_reduce_only`", "Operator", "Moves a market's reduce-only time earlier, never later"],
            ["`freeze_closing_snapshot`", "Operator", "Freezes the closing marks once new positions have stopped"],
            ["`process_closing`", "Operator; anyone once the closing window ends", "Cuts to 1×, or closes, a position still at risk, at the frozen marks"],
            ["`close_market`", "Operator", "Ends trading on a market"],
            ["`resolve_market`", "Operator", "Records the result held in the latest snapshot"],
            ["`set_config`", "Admin", "Changes parameters, within the limits below"],
            ["`set_risk_tier`", "Admin", "Sets one of the three risk tiers' leverage, margins, caps and insurance cap"],
            ["`set_market_tier`", "Admin", "Moves a market to a risk tier that is set, or back to the global settings"],
            ["`set_borrow_curve`", "Admin", "Sets the utilization borrow fee and when it starts; it charges nothing before then"],
            ["`set_paused`", "Admin or operator", "Pauses or resumes new positions"],
            ["`collect_protocol_fees`", "Admin", "Pays the accrued protocol fees out of the vault to a USDC account"],
            ["`admin_mint`", "Admin", "Mints devnet test USDC outside the faucet limit"],
            ["`initialize`, `resize_config`, `resize_pool`", "Admin", "Creates the config and pool; migrates their layouts after an upgrade"],
            ["`upgrade_position`, `upgrade_market`", "Anyone; the payer funds the extra rent", "Brings a position, or from the next program upgrade a market, from before an upgrade to the current layout"],
          ], { align: ["l", "l", "l"] }),
        ],
      },
      {
        title: "Accounts",
        blocks: [
          p("The vault derives the addresses below from seeds. Literal seed names use UTF-8. Public keys use their raw bytes."),
          table(["Account", "Seeds"], [
            ["Config", "`config`"],
            ["Pool", "`pool`"],
            ["Collateral vault", "`vault`"],
            ["Insurance vault", "`insurance`"],
            ["LP share mint", "`lp_mint`"],
            ["Mint authority", "`mint_authority`"],
            ["Market", "`market`, market id"],
            ["Market risk snapshot", "`market_risk`, market"],
            ["Position", "`position`, owner, market, nonce as 8 little-endian bytes"],
            ["Trader state (last nonce)", "`trader`, owner"],
            ["Faucet claim", "`faucet`, wallet"],
          ], { align: ["l", "l"] }),
          p("A market id is `sha256(source ‖ source id)`: one source byte (1 for Kalshi) followed by the market's ticker at the source."),
        ],
      },
      {
        title: "Signed quotes",
        blocks: [
          p("For opens, closes, partial closes and LP transactions, put the Ed25519 verification instruction immediately before the vault instruction. Include the signature, the configured price signer’s public key and the 178-byte message in the verification instruction itself."),
          table(["Bytes", "Field", "Encoding"], [
            ["16", "Domain, `solpred:quote:v1`", "ASCII"],
            ["32", "Vault program id", "Public key"],
            ["1", "Action: 0 open, 1 close, 2 LP deposit, 3 LP withdraw, 4 reduce", "u8"],
            ["32", "Owner: the trader or LP", "Public key"],
            ["32", "Market; the pool for LP quotes", "Public key"],
            ["32", "Position; all zeros for LP quotes", "Public key"],
            ["1", "Outcome: 0 YES, 1 NO; 0 for LP quotes", "u8"],
            ["8", "Price in millionths of 1 USDC; for LP quotes, the share price × 10¹²", "u64, little-endian"],
            ["8", "Largest size: notional for opens, shares for closes and reduces, USDC for deposits, LP shares for withdrawals", "u64, little-endian"],
            ["8", "Price timestamp, Unix seconds", "i64, little-endian"],
            ["8", "Expiry, Unix seconds", "i64, little-endian"],
          ], { align: ["r", "l", "l"] }),
          p(`The vault rejects a quote whose price is older than ${dur(P.maxPriceAgeSecs)} or stamped more than 60 s in the future, and one past its expiry. The quote names the position, and an open's position address includes a nonce above the trader's last, so each open quote works once. A partial close needs a newer price than the position's last partial close, so each reduce quote works once too.`),
        ],
      },
      {
        title: "Events",
        blocks: [
          p("Filter the indexer’s [event feed](/docs/api#get-api-events) by the exact event name in the first column."),
          table(["Event", "Emitted when"], [
            ["`PositionOpened`", "A position opens"],
            ["`MarginAdded`", "Margin is added"],
            ["`PositionReduced`", "Part of a position is closed"],
            ["`PositionClosed`", "A position is closed by its owner"],
            ["`PositionLiquidated`", "A position is partly or fully liquidated"],
            ["`PositionDeleveraged`", "A position is cut to 1× in the reduce-only phase"],
            ["`ClosingSnapshotFrozen`", "A market's closing marks are frozen"],
            ["`ClosingProcessed`", "A position at risk is processed at the closing marks"],
            ["`PositionSettled`", "A position is paid out after resolution or a void"],
            ["`InsuranceDrawn`", "The insurance fund covers a loss beyond what a trader paid in"],
            ["`MarketCreated`", "A market is listed"],
            ["`ReduceOnlyMoved`", "A market's reduce-only time moves earlier"],
            ["`SnapshotPushed`", "The operator writes a market's marks and phase"],
            ["`MarketClosed`", "Trading on a market ends"],
            ["`MarketResolved`", "A market's result is recorded"],
            ["`MarketSettled`", "The last position in a resolved market is settled"],
            ["`LpDeposited`", "LP shares are minted"],
            ["`LpWithdrawn`", "LP shares are burned"],
            ["`FaucetMinted`", "The faucet mints devnet test USDC"],
            ["`ProtocolFeesCollected`", "The treasury's fees are collected"],
            ["`PausedSet`", "New positions are paused or resumed"],
            ["`ConfigUpdated`", "Parameters change"],
            ["`RiskTierSet`", "A risk tier's limits change"],
            ["`MarketTierSet`", "A market moves to another risk tier"],
          ], { align: ["l", "l"] }),
        ],
      },
      {
        title: "Errors",
        blocks: [
          p("Match the custom error number in your wallet or explorer to the program message below."),
          table(["Code", "Message", "What to do"], USER_ERRORS.map(([name, action]) => vaultError(name, action)).sort((a, b) => Number(a[0]) - Number(b[0])), { align: ["r", "l", "l"] }),
        ],
      },
      {
        title: "Admin limits",
        blocks: [
          p("The vault rejects a parameter change outside the allowed range. The last column shows the configured value."),
          table(["Parameter", "Allowed", "Now"], [
            ["Highest leverage", "1× to 10×", lev(P.maxLeverageBps)],
            ["Entry margin", "Above the maintenance margin, up to 100%", pct(P.entryMarginBps)],
            ["Open fee", "Up to 5%", pct(P.openFeeBps)],
            ["Profit fee", "Up to 50%", pct(P.profitFeeBps)],
            ["Holding fee", "Up to 1% a day", `${pct(P.holdingFeeBpsPerDay)} a day`],
            ["Oldest accepted price", "5 s to 300 s", dur(P.maxPriceAgeSecs)],
            ["Closing window", "1 min to 24 h", dur(P.closingWindowSecs)],
            ["Settlement window", "1 min to 7 days", dur(P.settleWindowSecs)],
            ["Floor buffer", "Up to 50% of the entry price", pct(P.liqFloorEntryBps)],
            ["Minimum holding time", "Up to 1 h", P.minHoldSecs > 0 ? dur(P.minHoldSecs) : "None"],
            ["Per-side cap", "At most the per-market cap", P.sideCapBps > 0 ? pct(P.sideCapBps) : "Off"],
            ["Price signer", "Not the operator key", ""],
          ], { align: ["l", "l", "r"] }),
          note(stamp(f)),
        ],
      },
    ],
  };
}
