import { addrLink, dur, pct, type Facts } from "../facts";
import { figure, ol, p, table, ul, type TopicBody } from "../model";

export function architecture(f: Facts): TopicBody {
  const c = f.cfg;
  const P = c.params;
  return {
    intro: "The wallet signs the trade. The price service supplies a signed quote and pays the network fee. The Solana vault checks both signatures, holds collateral and records the position.",
    sections: [
      {
        title: "System diagram",
        blocks: [figure("architecture")],
      },
      {
        title: "Components",
        blocks: [
          table(["Component", "Responsibility", "Location or cadence"], [
            ["Web app", "Markets, trading, Portfolio, Earn and Faucet. Your wallet signs here.", "In your browser"],
            ["Price service", "Calculates marks and quotes, values LP shares and sponsors user transactions", "Book polling every 3 s by default"],
            ["Market sync", "Lists new Kalshi markets", "Every 5 min"],
            ["Liquidator", "Checks every open position; liquidates, or cuts to 1× in reduce-only", "Positions every 5 s, marks every 1 s"],
            ["Relayer", "Updates market phases, records closing marks and settles positions", "Every 15 s by default"],
            ["Indexer", "Reads confirmed vault events into SQLite or PostgreSQL for the history API", "Polls Solana RPC"],
            ["Supervisor", "Routes requests, restarts workers and monitors their SOL balances", "Backend host"],
            ["Vault program", "Holds collateral, the pool and the insurance fund; enforces margin, fees, liquidation and settlement", "Solana devnet"],
          ], { align: ["l", "l", "l"] }),
        ],
      },
      {
        title: "Life of a trade",
        blocks: [
          ol(
            "The app sends your wallet address, market, side, margin and leverage to `POST /tx/open`.",
            "The price service checks the market and prices the requested size. It returns a transaction with the signed quote immediately before the vault instruction.",
            "Your wallet signs the transaction, and the app sends it to `POST /tx/submit`.",
            `The service verifies your signature and checks the age of the book (${dur(c.quoteTtlSecs)} maximum). It compares the current base price with the quoted base price, allowing the larger of ${pct(c.slippageBps)} of the signed price and 0.5¢. The sponsor then co-signs, journals and broadcasts the transaction.`,
            "The vault verifies the quote and its nonce, checks margin, the market's cap and the pool's free liquidity, takes your margin and reserves the max payout.",
            "The indexer stores the `PositionOpened` event. Portfolio reads the position from the chain and its history from the indexer.",
          ),
        ],
      },
      {
        title: "Keys",
        blocks: [
          table(["Key", "Can", "Address"], [
            ["Admin", "Change parameters within fixed limits, pause new positions, collect protocol fees", addrLink(P.admin)],
            ["Operator", "List markets, write snapshots, liquidate, cut to 1×, freeze closing marks, close and resolve markets", addrLink(c.operator)],
            ["Price signer", "Sign quotes and LP share prices; nothing else", addrLink(c.priceSigner)],
            ["Fee sponsor", "Pay fees and rent for the transactions the price service builds for users", addrLink(c.sponsor)],
            ["Treasury", "Token account that receives collected protocol fees", addrLink(P.treasury)],
          ], { align: ["l", "l", "l"] }),
          p("The vault refuses a configuration in which the price signer is the operator, so the key that prices trades cannot also liquidate or resolve. The price service also refuses to run with the operator as its fee sponsor."),
        ],
      },
      {
        title: "What the vault enforces",
        blocks: [
          p("Before changing an account, the vault checks the transaction against its stored configuration:"),
          ul(
            `A trade needs a quote from the price signer naming your wallet, the market, the side, the price and the largest size. It must land before the quote expires and within ${dur(P.maxPriceAgeSecs)} of the price.`,
            "Margin, leverage, the market's cap and the pool's free liquidity are checked at every open.",
            "A liquidation must meet the vault's own formula at the snapshot mark. The operator cannot liquidate a healthy position, or one paid in full.",
            "Snapshots only move forward in time, and a recorded result cannot change.",
            "Settlement pays by the recorded result, and anyone can send it.",
            "Configuration changes stay within fixed [limits](/docs/program#admin-limits).",
          ),
          p("The operator supplies the market snapshots and results. The vault checks these inputs against its rules. It does not independently read Kalshi or verify a real-world outcome."),
        ],
      },
    ],
  };
}
