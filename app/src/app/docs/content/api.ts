import { INDEXER_URL, PRICE_URL } from "@/lib/api";
import samples from "../api-examples.json";
import { dur, pct, when, type Facts } from "../facts";
import { code, h3, note, p, table, ul, type Block, type TopicBody } from "../model";

type Sample = { path: string; fetchedAt: string; body: unknown };

function sample(key: keyof typeof samples, trimmed = true, before?: string): Block {
  const s = samples[key] as Sample;
  return code(JSON.stringify(s.body, null, 2), `Response to \`GET ${s.path}\` on devnet, ${when(Date.parse(s.fetchedAt) / 1000)}${trimmed ? ", trimmed" : ""}${before ? `, captured before ${before}` : ""}`);
}

export function api(f: Facts): TopicBody {
  const c = f.cfg;
  const ttl = dur(c.quoteTtlSecs);
  const oneHost = PRICE_URL === INDEXER_URL;
  return {
    intro: "The price service and the indexer serve JSON over HTTPS. Reads need no key. The transaction routes exist for the app, and are limited per network and per wallet.",
    sections: [
      {
        title: "Base URL",
        blocks: [
          code(oneHost ? PRICE_URL : `${PRICE_URL}    price service\n${INDEXER_URL}    indexer`),
          p(oneHost
            ? "Both services answer on this host. Paths under `/api/` go to the indexer, `/status` to the supervisor, and every other path to the price service."
            : "Paths under `/api/` belong to the indexer and every other path to the price service."),
          p("Any origin may call it: responses carry CORS headers for the caller's origin. Nothing sets cache headers, so poll at the rate you need; the app reads a market every 2 s."),
          ...(f.backend === "older"
            ? [note("The backend at this address runs an earlier build than this page describes. Until it is updated, position history ignores `before` and `asOf` and has no `lastSlot`, events have no `txIndex`, pool history points have no `ordered`, `/lp/quote` has no `slot` or `valuedAt`, `/health` has no `work`, `/status` has no `release`, and a `limit` that isn't a whole number fails with a 500.")]
            : []),
        ],
      },
      {
        title: "Formats",
        blocks: [
          table(["Value", "Format", "Example"], [
            ["Outcome prices", "Integer string in millionths of 1 USDC", "`\"650000\"` is 65¢"],
            ["Book prices, spreads, chart points", "JSON number from 0 to 1", "`0.96`"],
            ["Devnet test USDC", "Integer string in base units, 6 decimals", "`\"1000000\"` is 1"],
            ["Position shares", "Integer string, 6 decimals; 1,000,000 is one share paying 1 if it wins", "`\"76923076\"`"],
            ["LP share prices", "Integer string scaled by 10¹²", "`\"1003525098192\"` is 1.003525"],
            ["Leverage, fees, margins", "Basis points: 10,000 is 1× or 100%", "`20000` is 2×"],
            ["Times", "Unix seconds; `/history` points, `/signed-prices` and build `expiresAt` use milliseconds", "`1796335200`"],
            ["Outcomes", "0 is YES, 1 is NO; 255 means not decided", "`0`"],
          ], { align: ["l", "l", "l"] }),
          p("An error is `{ \"error\": message }` with its HTTP status. Some carry details: `retryAfterSecs` with a `retry-after` header on 429s, `stale` and `priceAgeSecs` when a price is stale, `paused` when a source is paused, and `submitted: false` when a transaction was not sent."),
          p("Where a route takes `limit`, a value that isn't a whole number from 1 up means the route's default, and one above its maximum means the maximum."),
        ],
      },
      {
        title: "Markets and prices",
        blocks: [
          h3("GET /config"),
          p("Addresses (`programId`, `pool`, `vault`, `lpMint`, `usdcMint`, `operator`, `sponsor`, `priceSigner`), the price service's settings (`markNotionalUsd`, `maxSpread`, `maxMarkDiscount`, `quoteTtlSecs`, `slippageBps`), the active `sources`, `features`, `dataRights`, and `params`: every field of the on-chain config, refreshed every 60 s. These docs read their numbers from it."),
          sample("config"),
          h3("GET /markets"),
          p("Every market the service tracks, settled and voided ones included, earliest close first. A market carries its on-chain state (`status`, `closeTs`, `reduceOnlyTs`, `reserved`, `openInterest`, `openPositions`, `winningOutcome`), Kalshi's details (`sourceId`, `title`, `yesLabel`, `noLabel`, `url`, `sourceStatus`), price freshness (`priceTs`, `priceAgeSecs`, `stale`, `paused`) and one object per side:"),
          table(["Side field", "Meaning"], [
            ["`mark`, `rawMark`", "Smoothed and raw mark, in millionths; null without enough bids"],
            ["`openPrice`, `closePrice`", "Execution price before size impact: the higher and the lower of the two marks"],
            ["`bestBid`, `bestAsk`, `spread`", "From the book; the ask is 1 minus the other side's best bid"],
            ["`bidDepthUsd`", "Total bids, whole USD"],
            ["`tradable`, `openable`, `reason`", "Whether it can be closed and opened; `reason` says why not"],
            ["`maxOpenNotional`", "Largest open notional that fits the book now, whole USD; null unless openable"],
            ["`bids`", "Up to 50 levels, best first: `[price, contracts]`"],
          ], { align: ["l", "l"] }),
          sample("markets"),
          h3("GET /markets/:address"),
          p("One market in the same shape. 400 if the address is not base58, 404 if the market is unknown."),
          h3("GET /marks"),
          p("A compact map from market address to `status`, `priceTs`, `stale`, `source` (Kalshi's status and result), and per side `mark`, `index` (the raw mark) and `tradable`. Markets never priced are left out."),
          sample("marks"),
          h3("GET /history"),
          p("A market's price series, oldest first: `{ t, yes, no }` with `t` in milliseconds and prices from 0 to 1. Parameters: `market` (required) and `since`, in milliseconds, default 24 h ago."),
          sample("history"),
          h3("GET /quote"),
          p("The current unsigned prices for one side: `market` (required) and `outcome`, 0 for YES and 1 for NO. It is indicative only; a signed, size-adjusted price comes from building the trade."),
          h3("GET /stream"),
          p("Server-sent events. Each `data:` line is a market object, sent after every successful book read, about every 3 s for each active market; a `: ping` comment follows every 15 s. There is no replay, so read `/markets` first."),
          h3("GET /signed-prices"),
          p("The newest 500 confirmed transactions the service built, newest first, optionally for one `market`. Trades show the signed `price` and `priceTs` and the book when the transaction confirmed (`sourceBook`); every record has `kind`, `owner`, `signature` and `at` in milliseconds."),
        ],
      },
      {
        title: "Pool",
        blocks: [
          h3("GET /lp/quote"),
          p("The pool's valuation now. `depositPrice` and `withdrawPrice` are the share prices a deposit or a withdrawal would get, scaled by `scale` (10¹²); `bookPrice` ignores open positions; `unrealized` is the change in pool assets if every position closed at its mark; `unpriced` counts positions valued at their worst case for lack of a fresh price; `free` is liquidity that can be withdrawn. `slot` and `valuedAt` say which chain state was valued; 503 with `retryable: true` means the pool changed during three reads in a row."),
          sample("lpQuote", true, "`slot` and `valuedAt` were added"),
          h3("GET /api/pool/history"),
          p("One point per pool event, oldest first: `t`, `lpAssets`, `reserved`, `lpSupply` and `sharePrice`, the book share price as a decimal. `ordered: false` marks a point whose slot holds transactions not yet placed in block order. Processing at the closing snapshot changes the pool without a point of its own: its event carries no pool state, so the next point includes the change."),
          sample("poolHistory", true, "`ordered` was added"),
          h3("GET /api/stats"),
          p("Totals over all events: `volume` (opening notional), counts of `opens`, `cuts`, `closes`, `reduces`, full `liquidations` and `partialLiquidations`, `settlements`, then `fees`, `penalties` and `traderPnl` in USDC. A position processed at the closing snapshot counts as a cut or a close; its event does not break out fees, so they are missing from `fees`, and its `traderPnl` is the change in margin plus the payout."),
          sample("stats", false),
        ],
      },
      {
        title: "History",
        blocks: [
          h3("GET /api/positions/history"),
          p("One row per position for a wallet, rebuilt from its events and ordered by last activity, newest first."),
          table(["Parameter", "Meaning"], [
            ["`owner`", "Wallet address; without it the response is empty"],
            ["`limit`", "1 to 500, default 200"],
            ["`before`", "Cursor `<lastSlot>:<position>` from the last row of the previous page"],
            ["`asOf`", "A slot; only events up to it count. Pass the first page's first `lastSlot` on later pages so new activity cannot shift them"],
          ], { align: ["l", "l"] }),
          p("Every row has `position`, `market`, `status` (`open`, `closed`, `liquidated`, `won`, `lost` or `voided`), `marginAdded` and `lastSlot`. Opening fields come from the open (`outcome`, `shares`, `entryPrice`, `notional`, `marginIn`, `openFee`, `leverageBps`, `openedAt`, `openSignature`), and the rest from whatever happened next: partial closes, cuts to 1×, partial liquidations, and the close, liquidation or settlement with `exitPrice`, `pnl`, `payout` and fees. A position processed at the closing snapshot has `closing`: `cut` with the cut fields at the closing mark, or `closed` with `exitPrice`, `payout` and `unpaidLoss`; that event carries no P&L or fees. Fields with no event behind them are left out."),
          sample("positionsHistory", true, "`lastSlot` was added"),
          h3("GET /api/trades"),
          p("The latest position events, newest first: opens, margin added, partial closes, closes, liquidations, cuts to 1×, processing at the closing snapshot and settlements. Parameters: `market` and `limit` (default 100)."),
          sample("trades", true, "`txIndex` was added"),
          h3("GET /api/events"),
          p("Every vault event, newest first, filtered by any of `owner`, `market`, `position` and `name` (the event names on [Program reference](/docs/program#events)), with `limit` up to 2,000, default 200. Each has `signature`, `slot`, `txIndex` (its place in the block, when the slot holds several vault transactions), `time`, `name`, `position`, `owner`, `market` and the decoded `data`."),
          sample("events", true, "`txIndex` was added"),
        ],
      },
      {
        title: "Transactions",
        blocks: [
          p("The app builds every transaction through these routes, signs it in the wallet and hands it back. They are listed so an integration can do the same."),
          table(["Route", "Body", "Adds to the response"], [
            ["`POST /tx/open`", "`owner`, `market`, `outcome`, `marginIn`, `leverageBps`", "`price`, `priceTs`, `position`, and a `preview` with notional, fees, shares, max payout and liquidation price"],
            ["`POST /tx/close`", "`owner`, `position`", "`price`, `priceTs`, and a `preview` with P&L, fees and payout"],
            ["`POST /tx/reduce`", "`owner`, `position`, `shares`", "`price`, `priceTs`, and a `preview` with P&L, payout and shares left"],
            ["`POST /tx/add-margin`", "`owner`, `position`, `amount`", ""],
            ["`POST /tx/lp-deposit`", "`owner`, `amount`, optional `minShares`", "A `preview` with share price, shares and minimum"],
            ["`POST /tx/lp-withdraw`", "`owner`, `shares`, optional `minUsdc`", "A `preview` with share price, amount and minimum"],
            ["`POST /tx/faucet`", "`owner`, `amount`", ""],
            ["`POST /tx/submit`", "`txId`, `transaction` signed by the owner", "200 `confirmed` or 202 `pending`, with the `signature`"],
            ["`GET /tx/status?txId=`", "", "`unsubmitted`, `pending`, `confirmed`, `failed` or `expired`"],
          ], { align: ["l", "l", "l"] }),
          p(`A build returns \`{ txId, transaction, expiresAt }\`: a base64 version-0 transaction whose fee payer is the sponsor. A trade's quote expires ${ttl} after its price was read; other builds are kept for 90 s. Sign the transaction as it is. The wallet may add compute-budget instructions with a priority fee up to 100,000 lamports, Lighthouse assertions, or a newer blockhash, and nothing else.`),
          p(`At submission the service checks the owner's signature and, for trades, the quote's age and that the price has not moved more than the larger of ${pct(c.slippageBps)} and 0.5¢. It then co-signs as the sponsor, records the transaction, and sends it. A 202 means the outcome is not known yet: poll \`/tx/status\` every few seconds rather than building again. A finished transaction's status stays available for 15 minutes.`),
          p("Limits per network address:"),
          ul(
            "Builds: 60 a minute, of which opens 60 an hour",
            "Submissions: 60 a minute",
            "Faucet: 3 an hour and 10 a day",
            "Every build also counts toward 30 a minute for its wallet",
          ),
          p("Across everyone, the sponsor pays rent for at most 20 new accounts an hour and 60 a day. A faucet claim that creates a wallet's USDC account counts, and so does a wallet's first LP deposit, which creates its LP account. Over a limit, the response is 429 with the time to wait."),
        ],
      },
      {
        title: "Health",
        blocks: [
          h3("GET /health"),
          p("The price service's own check: addresses, the number of markets tracked, the time, and `work.problems`, which lists any job that has failed three or more times in a row (live prices, pool valuation, the submission journal) or a loop that has failed five times."),
          sample("health", false, "`work` was added"),
          h3("GET /status"),
          p("The supervisor's view: `release`, the commit the backend was built from (null for a build from a working copy rather than a release export), each worker's `running`, `healthy`, uptime and restarts, the SOL balance of the operational wallets, and active `alerts`. It answers 503 when anything is wrong, so it suits an uptime check."),
          sample("status", true, "`release` was added"),
        ],
      },
    ],
  };
}
