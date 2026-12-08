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
    intro: "Read markets and prices from the price service. Read confirmed trades and wallet history from the indexer. To submit a transaction, first build it, sign it in the wallet, then send it with its transaction ID.",
    sections: [
      {
        title: "Base URL",
        blocks: [
          code(oneHost ? PRICE_URL : `${PRICE_URL}    price service\n${INDEXER_URL}    indexer`),
          p(oneHost
            ? "Both services answer on this host. Paths under `/api/` go to the indexer, `/status` to the supervisor, and every other path to the price service."
            : "Paths under `/api/` belong to the indexer and every other path to the price service."),
          p("List available markets with a read-only request:"),
          code(`curl -sS '${PRICE_URL}/markets'`),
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
          p("Errors include an HTTP status and an `error` message. On 429, honor the `retry-after` header. For quote errors, check `paused`, `stale` and `priceAgeSecs`. A response with `submitted: false` means the service did not broadcast the transaction."),
          p("For paginated reads, omit `limit` to use the default. Values above the maximum are capped."),
        ],
      },
      {
        title: "Markets and prices",
        blocks: [
          h3("GET /config"),
          p("Use `/config` to find program and account addresses, enabled features and source availability. The top-level pricing settings include book depth, spread limits and quote lifetime. The `params` object contains the on-chain configuration, refreshed every 60 seconds."),
          sample("config"),
          h3("GET /markets"),
          p("Lists tracked markets by close time, including settled and voided markets. Use `status` for the on-chain phase and `sourceStatus` for Kalshi’s status. Before showing an open button, check `paused`, `stale` and the selected side’s `openable` flag."),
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
          p("Returns the same fields as a row in `/markets`. An invalid base58 address returns 400. A valid but unknown market returns 404."),
          h3("GET /marks"),
          p("A compact map from market address to `status`, `priceTs`, `stale`, `source` (Kalshi's status and result), and per side `mark`, `index` (the raw mark) and `tradable`. Markets never priced are left out."),
          sample("marks"),
          h3("GET /history"),
          p("Pass `market` and optionally `since` in Unix milliseconds. The default window is 24 hours. Points arrive oldest first as `{ t, yes, no }`, with prices between 0 and 1. An untracked address returns 404."),
          sample("history"),
          h3("GET /quote"),
          p("Pass `market` and `outcome` (0 for YES, 1 for NO) for an unsigned indication. Build a trade to obtain a signed price for a specific size."),
          h3("GET /stream"),
          p("Server-sent events. Each `data:` line is a market object, sent after every successful book read, about every 3 s for each active market; a `: ping` comment follows every 15 s. There is no replay, so read `/markets` first. A network may hold 4 streams open, and the service 200 in all; a reader that falls more than 1 MiB behind is disconnected."),
          h3("GET /signed-prices"),
          p("The newest 500 confirmed transactions the service built, newest first, optionally for one `market`. Trades show the signed `price` and `priceTs` and the book when the transaction confirmed (`sourceBook`); every record has `kind`, `owner`, `signature` and `at` in milliseconds."),
        ],
      },
      {
        title: "Pool",
        blocks: [
          h3("GET /lp/quote"),
          p("Use `depositPrice` for incoming funds and `withdrawPrice` for redemptions. Divide either by `scale` (10¹²) for the price per LP share. `bookPrice` excludes open-position P&L. `unrealized` estimates the effect of closing those positions, and `unpriced` counts those without a fresh mark."),
          p("`free` is the amount available for withdrawals. `slot` and `valuedAt` identify the valuation. The service caches it for up to three seconds. A 503 with `retryable: true` means it could not reconcile the pool snapshot in three attempts."),
          sample("lpQuote", true, "`slot` and `valuedAt` were added"),
          h3("GET /api/pool/history"),
          p("Returns pool assets, reserves, LP supply and book share price after each indexed pool event, oldest first. A point with `ordered: false` has unresolved transaction order within its slot. Closing-snapshot processing has no pool-state fields, so its effect appears in the next point."),
          sample("poolHistory", true, "`ordered` was added"),
          h3("GET /api/stats"),
          p("Returns opening volume, position counts, fees, penalties and trader P&L. Volume counts opening notional. For closing-snapshot processing, the indexer counts a cut or close and derives P&L from the margin change and payout. That event has no fee breakdown, so those fees are absent from the total."),
          sample("stats", false),
        ],
      },
      {
        title: "History",
        blocks: [
          h3("GET /positions"),
          p("Pass a wallet address as `owner` to read its open positions at confirmed commitment. Each row contains the account address and base64 position data. The price service shares the scan across wallets for four seconds. An empty array means the wallet has no open positions; a 503 means the read failed."),
          h3("GET /pool"),
          p("Returns the pool, LP mint and vault accounts as base64 data at confirmed commitment, with the slot of the read. The price service reads them once for all wallets and renews the read four seconds after it completes. A 503 means the read failed."),
          h3("GET /balances"),
          p("Pass a wallet address as `owner` to read its devnet test USDC and LP token balances in base units at confirmed commitment. A wallet without a token account has a balance of 0. The price service combines reads from all wallets into one RPC call at most every two seconds and reuses a balance for four seconds; `fresh=1`, which the app sends after a transaction, skips the reuse. A 503 means the read failed."),
          h3("GET /api/positions/history"),
          p("One row per position for a wallet, rebuilt from its events and ordered by last activity, newest first."),
          table(["Parameter", "Meaning"], [
            ["`owner`", "Wallet address; without it the response is empty"],
            ["`limit`", "1 to 500, default 200"],
            ["`before`", "Cursor `<lastSlot>:<position>` from the last row of the previous page"],
            ["`asOf`", "A slot; only events up to it count. Pass the first page's first `lastSlot` on later pages so new activity cannot shift them"],
          ], { align: ["l", "l"] }),
          p("Each row identifies the position, market, status, total margin added and last activity slot. Opening events supply the side, entry price, original size and `openSignature`. Later events supply reductions, liquidations and the final payout. Fields are absent when the corresponding event is missing."),
          p("For closing-snapshot processing, `closing: cut` carries the remaining position details. `closing: closed` carries `exitPrice`, `payout` and `unpaidLoss`. That event does not report fees or P&L."),
          sample("positionsHistory", true, "`lastSlot` was added"),
          h3("GET /api/trades"),
          p("Returns position activity, newest first. Filter by `market` and set `limit` to change the default of 100 events."),
          sample("trades", true, "`txIndex` was added"),
          h3("GET /api/events"),
          p("Filter by `owner`, `market`, `position` or [event name](/docs/program#events). The default limit is 200 and the maximum is 2,000. Each row includes the transaction signature, slot, time and decoded event data. For slots with multiple vault transactions, `txIndex` gives the transaction’s place in the block when known."),
          sample("events", true, "`txIndex` was added"),
        ],
      },
      {
        title: "Transactions",
        blocks: [
          p("For a wallet-signed action, call its build route first. Submit the signed transaction with the same `txId`."),
          table(["Route", "Body", "Adds to the response"], [
            ["`POST /tx/open`", "`owner`, `market`, `outcome`, `marginIn`, `leverageBps`, optional `maxPrice`", "`price`, `priceTs`, `position`, and a `preview` with notional, fees, shares, max payout and liquidation price"],
            ["`POST /tx/close`", "`owner`, `position`, optional `minPrice`", "`price`, `priceTs`, and a `preview` with P&L, fees and payout"],
            ["`POST /tx/reduce`", "`owner`, `position`, `shares`, optional `minPrice`", "`price`, `priceTs`, and a `preview` with P&L, payout and shares left"],
            ["`POST /tx/add-margin`", "`owner`, `position`, `amount`", ""],
            ["`POST /tx/lp-deposit`", "`owner`, `amount`, optional `minShares`", "A `preview` with share price, shares and minimum"],
            ["`POST /tx/lp-withdraw`", "`owner`, `shares`, optional `minUsdc`", "A `preview` with share price, amount and minimum"],
            ["`POST /tx/faucet`", "`owner`, `amount`", ""],
            ["`POST /tx/submit`", "`txId`, `transaction` signed by the owner", "200 `confirmed` or 202 `pending`, with the `signature`"],
            ["`GET /tx/status?txId=`", "", "`unsubmitted`, `pending`, `confirmed`, `failed` or `expired`"],
          ], { align: ["l", "l", "l"] }),
          p(`Build routes return \`txId\`, a base64 version-0 \`transaction\`, and \`expiresAt\` in milliseconds. The sponsor is the fee payer. The service keeps non-trade builds for 90 seconds. It permits wallet-added compute-budget instructions up to 100,000 lamports in priority fees, Lighthouse assertions and a refreshed blockhash.`),
          p(`The service verifies the wallet signature before sponsoring and broadcasting. For trades it also checks the book age (maximum ${ttl}) and the change in base price. The permitted change is the larger of 0.5¢ and ${pct(c.slippageBps)} of the signed price.`),
          p("`maxPrice` and `minPrice` are the worst price, in millionths, that the caller accepts. If the price at build time, size impact included, is beyond it, the build returns 409 with the current `price` and the `limit`. The app sends the price on screen plus the same tolerance as the submit check."),
          p("If submit returns 202, poll `/tx/status` with the original `txId`. Building again creates a separate request. Terminal statuses remain available for a limited time (15 minutes from creation under the default retention policy)."),
          p("Limits per network address:"),
          ul(
            "Reads (every GET except `/health`): 600 a minute on the price service, and a separate 600 a minute on the indexer’s `/api/` paths",
            "Builds: 60 a minute, of which opens 60 an hour",
            "Submissions: 60 a minute",
            "Faucet: 3 an hour and 10 a day",
            "Every build also counts toward 30 a minute for its wallet",
          ),
          p("The sponsor’s shared rent budget covers up to 20 new accounts per hour and 60 per day. Creating a USDC account on a faucet claim or an LP account on a first deposit counts against that budget."),
        ],
      },
      {
        title: "Health",
        blocks: [
          h3("GET /health"),
          p("The price service's own check: addresses, the number of markets tracked, the time, and `work.problems`, which lists any job that has failed three or more times in a row (live prices, pool valuation, the submission journal) or a loop that has failed five times."),
          sample("health", false, "`work` was added"),
          h3("GET /status"),
          p("Use this endpoint for uptime monitoring. It includes worker health and restart counts, operational wallet balances, active alerts and the deployed commit (`release`, when available). An unhealthy stack returns 503."),
          sample("status", true, "`release` was added"),
        ],
      },
    ],
  };
}
