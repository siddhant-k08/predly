export type Topic = {
  slug: string;
  group: string;
  label: string;
  title: string;
  intro: string;
  sections: { title: string; body: string }[];
};

export const topics: Topic[] = [
  {
    slug: "", group: "Get started", label: "Overview", title: "Leveraged prediction markets",
    intro: "Trade YES or NO on event outcomes with up to 4× leverage on Solana devnet.",
    sections: [
      { title: "How it works", body: "A share pays one devnet test USDC if its outcome wins and zero if it loses. Leverage lets your margin control more shares. The liquidity pool takes the other side and reserves funds for the potential payout." },
      { title: "Your first position", body: "Connect a devnet wallet or choose a burner wallet. Claim devnet test USDC from the faucet, select a tradable side in Markets, and review the quote before signing. Track the confirmed position in Portfolio." },
    ],
  },
  {
    slug: "architecture", group: "Get started", label: "Architecture", title: "System architecture",
    intro: "Off-chain workers read market data and prepare transactions. The Solana vault holds collateral and enforces each position’s rules.",
    sections: [
      { title: "From book to position", body: "Market sync lists eligible events. The price service reads the Kalshi book and signs a quote. The trader signs the transaction, and the vault checks the quote and reserves the pool’s exposure before opening the position." },
      { title: "From position to history", body: "The liquidator watches margin health. The relayer follows market closure and resolution, then submits settlement transactions. The indexer reads confirmed vault events to build trade and position history." },
    ],
  },
  {
    slug: "trading", group: "Protocol", label: "Trading & fees", title: "Trading and fees",
    intro: "Select a side, post margin, and sign a time-limited quote. Your entry price and share count determine how price changes affect the position.",
    sections: [
      { title: "Opening a trade", body: "Choose a market accepting new positions. Review the amount, leverage, execution price, and fee. Available leverage and size depend on market conditions and pool capacity. An expired quote requires a new signature." },
      { title: "Managing a position", body: "In Portfolio, add margin or close 25%, 50%, or all of a position. A partial close keeps the remaining shares at the original entry price." },
      { title: "Fees", body: "An opening fee applies to position notional. Holding costs accrue while the position is open. A profit fee applies to positive realized price gains. Review the amounts shown for your transaction before signing." },
    ],
  },
  {
    slug: "pricing", group: "Protocol", label: "Oracle & pricing", title: "Oracle and execution prices",
    intro: "Kalshi’s order book supplies the prices used for devnet trading. Trades execute against the pool on Solana.",
    sections: [
      { title: "Mark price", body: "The price service measures available depth, smooths the observed price, and limits abrupt mark changes. A stale feed can prevent new quotes." },
      { title: "Execution price", body: "The quote accounts for the selected side and trade size. A thin book can increase price impact or reduce the largest permitted open." },
    ],
  },
  {
    slug: "liquidation", group: "Protocol", label: "Liquidation & settlement", title: "Liquidation and settlement",
    intro: "Leverage increases both gains and losses. The vault checks maintenance margin against an on-chain price snapshot.",
    sections: [
      { title: "Maintenance margin", body: "When equity falls below the maintenance requirement, the liquidator can submit a partial or full liquidation. Adding margin increases the buffer against an adverse move." },
      { title: "Market close", body: "During reduce-only trading, new positions are restricted and leveraged positions may be reduced to 1×. The relayer can freeze a closing snapshot to process remaining at-risk positions. Without a usable snapshot, those positions can settle at the event result." },
      { title: "Resolution", body: "The relayer submits the source outcome. The vault settles remaining shares at the winning or losing payout. A void follows the vault’s refund rules." },
    ],
  },
  {
    slug: "liquidity", group: "Protocol", label: "Liquidity pool", title: "Providing liquidity",
    intro: "Deposit devnet test USDC in Earn to receive shares in the pool that backs trader payouts.",
    sections: [
      { title: "Share value", body: "Pool shares reflect trader gains and losses as well as fees. Deposits and withdrawals use a signed valuation that accounts for open positions and a minimum amount received." },
      { title: "Withdrawals", body: "Redeem LP shares in Earn. Funds reserved for outstanding positions are unavailable for withdrawal until the vault releases them." },
    ],
  },
  {
    slug: "api", group: "Build", label: "API reference", title: "Read API",
    intro: "The price service publishes market data. The indexer serves confirmed vault events and position history.",
    sections: [
      { title: "Market data", body: "GET /markets lists markets. GET /marks returns current marks. GET /history?market=<address> returns price history for a market." },
      { title: "Position history", body: "GET /api/positions/history?owner=<address> returns indexed positions for a wallet. GET /api/trades?market=<address> returns market activity." },
    ],
  },
];

export const topicUrl = (topic: Topic) => topic.slug ? `/docs/${topic.slug}` : "/docs";
export const sectionId = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "");
