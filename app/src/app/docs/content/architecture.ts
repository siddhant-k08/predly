import { addrLink, dur, pct, type Facts } from "../facts";
import { figure, ol, p, table, ul, type TopicBody } from "../model";

export function architecture(f: Facts): TopicBody {
  const c = f.cfg;
  const P = c.params;
  return {
    intro: "Off-chain services read Kalshi and prepare, sign and send transactions. The vault program on Solana holds every token and checks every rule, whoever sends the transaction.",
    sections: [
      {
        title: "System diagram",
        blocks: [figure("architecture")],
      },
      {
        title: "Components",
        blocks: [
          table(["Part", "Job", "Runs"], [
            ["Web app", "Markets, trading, Portfolio, Earn and Faucet. Your wallet signs here.", "In your browser"],
            ["Price service", "Reads Kalshi books, computes marks, prices and signs quotes, builds transactions and co-signs them as the fee sponsor, values the pool", "Reads books every 3 s"],
            ["Market sync", "Lists new Kalshi markets", "Every 5 min"],
            ["Liquidator", "Checks every open position; liquidates, or cuts to 1× in reduce-only", "Positions every 5 s, marks every 1 s"],
            ["Relayer", "Moves reduce-only, freezes closing marks, processes positions at risk, closes, resolves and settles markets", "Every 15 s"],
            ["Indexer", "Stores every confirmed vault event in SQLite or PostgreSQL and serves history", "As transactions confirm"],
            ["Supervisor", "Runs the services, routes HTTP, restarts any that fail, watches the operational wallets' SOL", "Always"],
            ["Vault program", "Holds collateral, the pool and the insurance fund; enforces margin, fees, liquidation and settlement", "Solana devnet"],
          ], { align: ["l", "l", "l"] }),
        ],
      },
      {
        title: "Life of a trade",
        blocks: [
          ol(
            "The app asks the price service to build the trade: `POST /tx/open` with your wallet, the market, the side, margin and leverage.",
            "The service checks that the market is open and its price fresh, prices your size from the book, and signs a quote with the price signer. It returns a transaction holding an Ed25519 check of that quote and `open_position`, with the fee sponsor as fee payer.",
            "Your wallet signs the transaction, and the app sends it to `POST /tx/submit`.",
            `The service checks your signature, that the quote is under ${dur(c.quoteTtlSecs)} old and that the price has not moved more than the larger of ${pct(c.slippageBps)} and 0.5¢. It co-signs as the sponsor, records the transaction in its journal, and sends it.`,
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
            ["Treasury", "Owner of the protocol's share of profit fees, recorded in the config", addrLink(P.treasury)],
          ], { align: ["l", "l", "l"] }),
          p("The vault refuses a configuration in which the price signer is the operator, so the key that prices trades cannot also liquidate or resolve. The price service also refuses to run with the operator as its fee sponsor."),
        ],
      },
      {
        title: "What the vault enforces",
        blocks: [
          p("The services choose prices and timing. The vault limits what they can do with them:"),
          ul(
            `A trade needs a quote from the price signer naming your wallet, the market, the side, the price and the largest size. It must land before the quote expires and within ${dur(P.maxPriceAgeSecs)} of the price.`,
            "Margin, leverage, the market's cap and the pool's free liquidity are checked at every open.",
            "A liquidation must meet the vault's own formula at the snapshot mark. The operator cannot liquidate a healthy position, or one paid in full.",
            "Snapshots only move forward in time, and a recorded result cannot change.",
            "Settlement pays by the recorded result, and anyone can send it.",
            "Configuration changes stay within fixed [limits](/docs/program#admin-limits).",
          ),
          p("Within those checks, the services decide which markets are listed, the marks and prices they sign, when positions are liquidated or cut and markets resolved, and whose transactions they pay for."),
        ],
      },
    ],
  };
}
