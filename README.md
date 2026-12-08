# Predly

Predly lets you trade Kalshi prediction markets with leverage, on Solana. You pick YES or NO, put down some margin, and take up to 4× the position. A shared liquidity pool sits on the other side of every trade, and a Solana program holds the money and pays out when the market resolves.

It runs on devnet with test USDC, so you can try it without risking anything.

[App](https://predly-sol.vercel.app) · [Docs](https://predly-sol.vercel.app/docs) · [Program on Explorer](https://explorer.solana.com/address/K2VByFhCm6LFrGJaTYMiSvancyq4ZvwMERftKaFjYni?cluster=devnet)

## The problem

On a normal prediction market, a share costs its full price up front. If you think YES at 40¢ is too cheap, the only way to bet bigger is to put in more money, and that money sits there until the event resolves.

Leverage fixes that, but it's tricky here. A share can go from 60¢ to zero the moment a result comes in, so a lending-style setup can easily end up with bad debt. Someone has to make sure winners always get paid and that losing positions are dealt with before the result, not after.

## Why use it

- **More exposure for less capital.** 100 USDC at 3× trades like 300.
- **Real markets.** Prices come straight from Kalshi's order book: BTC, ETH and SOL price markets, CPI, gas prices and more.
- **Winners always get paid.** When you open, the pool sets aside the most it could ever owe you, so your payout is reserved before the event even happens.
- **You can earn the other side.** Deposit into the pool and collect fees from traders, taking on their gains and losses.
- **No setup to try it.** Use a burner wallet in the browser, grab test USDC from the faucet, and the app pays your transaction fees.

## How it works

You choose a market, a side, your margin and leverage. The price service quotes a price from the live Kalshi book, signs it, and the Solana program checks that signature before it fills your trade.

From there, the position is watched until it's closed:

- If your margin runs low, the liquidator closes just enough of the position to make it safe again, or all of it if needed.
- Margin requirements go up as the market gets close to ending, and leveraged positions are cut to 1× right before the close.
- When the result comes in, winning shares pay 1 USDC and losing shares pay nothing. Anyone can trigger the payout.

Here's a real one from devnet: a [2× YES on an hourly BTC market](https://explorer.solana.com/tx/21BSTDaHio5RXTnxtuerUodaVvVaNdTj5KnVxbaKvouqkT7CufPq3QF2wWAcztyv3Jw27DkdhTZDkXUKwew7XW4o?cluster=devnet) that got [partly liquidated](https://explorer.solana.com/tx/5o6ZdgJZ5RPEFPYzHhis6oSkEk9fMa9wqzDsrFECj4wK24hmuSDDS1BXAV7eMn3mskeHig5opP57uYLDyxfAUXxD?cluster=devnet) [twice](https://explorer.solana.com/tx/2MLBc55fcvGuzXoxvhPhoHhGyWrB6ae6JbEgLVZbbsgwofUZuNkjpavqERuhygBGwESChoAADhw1VekmwQ9jzgKw?cluster=devnet), was [cut to 1×](https://explorer.solana.com/tx/2exgWboN2dY7XmLQotdDsM9pzRMssFviuEYRFx1FV17itgJRCbrxwvt531wF2t5tRC3ov2Ca7cburGnmbQJYAUoK?cluster=devnet) near the close, and [settled at zero](https://explorer.solana.com/tx/62DZLjBWYsJSSe7i4AqkQGDRkhzGuDu6DfGsACQ3W8zdYYrL7KiGmrNQB1xqNfvLdNec3Z72jzGuegrPDLXvytrr?cluster=devnet) when YES lost.

The full rules, including fees and the liquidation math, are in the [docs](https://predly-sol.vercel.app/docs).

## Architecture

```mermaid
flowchart LR
    Kalshi["Kalshi order books"]
    User["Trader or LP<br/>(wallet in browser)"]
    App["Web app<br/>Next.js"]

    subgraph Backend
        Price["Price service<br/>quotes, signs, pays fees"]
        Liq["Liquidator"]
        Relay["Relayer<br/>market lifecycle, settlement"]
        Index["Indexer"]
        DB[("Postgres / SQLite")]
    end

    Vault["Vault program<br/>Solana devnet"]

    Kalshi --> Price
    Kalshi --> Relay
    User --> App
    App -- "build and submit trades" --> Price
    App -- "history" --> Index
    App -- "read positions" --> Vault
    Price -- "signed quote + sponsored tx" --> Vault
    Liq -- "liquidate, cut to 1x" --> Vault
    Relay -- "close, resolve, settle" --> Vault
    Vault -- "events" --> Index
    Index --> DB
```

The app never sends a trade straight to the chain. It asks the price service to build one, your wallet signs it, and the service co-signs as fee payer and submits it. The program then checks the quote signature, the margin, and how much the pool has free before anything moves.

The program trusts the operator for market snapshots and results. It doesn't read Kalshi itself, but it does check every liquidation against its own formula, so a healthy position can't be liquidated.

## Tech stack

- **On-chain:** Rust, Anchor, tested with LiteSVM
- **Client SDK:** TypeScript, `@solana/kit`, Codama-generated bindings
- **Backend:** Node.js, Fastify, PostgreSQL or SQLite
- **Frontend:** Next.js, React, Tailwind CSS
- **Data:** Kalshi order books and results

## Running locally

You need Node 22.12+, pnpm 10, Rust 1.89, Anchor 1.2.2 (via AVM) and Solana CLI 4.x. The program targets SBPF v3, which 3.x validators reject. The local validator uses the keypair at `~/.config/solana/id.json`.

```sh
pnpm install
~/.avm/bin/anchor-1.2.2 keys sync
pnpm build:program
pnpm codegen
pnpm dev:local
```

Open http://127.0.0.1:3000. `keys sync` rewrites the program address in the source, so don't commit that change. Kalshi data is off locally by default; turn it on with `DATA_RIGHTS_PAUSED=none pnpm dev:local`.

Tests:

```sh
pnpm test
pnpm typecheck
cargo test -p vault   # after pnpm build:program
```

## Limitations

- Devnet only. Test USDC has no value.
- The operator is trusted for market data, results and running liquidations.
- If a Kalshi book is thin or stale, that side can't be traded until it recovers.
- LPs can only withdraw what isn't reserved for open positions.
