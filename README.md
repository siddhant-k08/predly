# Leverage Markets

Trade YES or NO on Kalshi prediction markets with up to **4× leverage on Solana devnet**. A shared liquidity pool takes the other side of each position, and an Anchor vault holds collateral and settles payouts on-chain. The app uses devnet test USDC.

[Open the app](https://solana-predictions-perps.vercel.app) · [Protocol docs](https://solana-predictions-perps.vercel.app/docs) · [Devnet program](https://explorer.solana.com/address/K2VByFhCm6LFrGJaTYMiSvancyq4ZvwMERftKaFjYni?cluster=devnet)

## The problem

A prediction-market position ties up capital until it closes or the event resolves. Leverage lets a trader take a larger position with the same margin, but the protocol has to price each side, reserve enough to pay winners, and manage positions that lose too much equity before the result.

## What Leverage Markets does

1. **Fund a wallet.** Connect a Solana wallet on devnet or create a burner in the browser. Claim test USDC from the faucet. The app sponsors transaction fees and account rent.
2. **Pick a market and a side.** Choose YES or NO, enter your margin, and select the leverage the market allows. Review the execution price, fees, and liquidation price before signing.
3. **Manage the position.** See P&L and margin health in Portfolio. While trading is available, add margin or close part or all of the position at a fresh quote.
4. **Hold through resolution.** The protocol reduces eligible leveraged positions to 1× during the reduce-only phase. Once the result is recorded, winning shares are worth one test USDC each and losing shares are worth zero, with fees accounted for in the payout.
5. **Provide liquidity.** Deposit test USDC in Earn to receive LP shares. LPs receive a share of fees and take the other side of traders’ gains and losses.

[Browse markets](https://solana-predictions-perps.vercel.app/market) · [Get test USDC](https://solana-predictions-perps.vercel.app/faucet) · [Earn](https://solana-predictions-perps.vercel.app/earn)

## How it works

### Order book prices and signed quotes

The price service reads both sides of the Kalshi book. It starts each side’s mark with the average price of selling $500 into that side’s bids and smooths it for margin and liquidation checks. Execution quotes also account for trade size. The trader signs the transaction, and the fee sponsor submits it after the service rechecks price freshness and movement. The vault verifies the signed quote and enforces margin, position size, and pool limits. [Pricing and quote rules](https://solana-predictions-perps.vercel.app/docs/pricing)

### The vault

The Anchor program holds trader margin and LP assets. When a position opens, it reserves the pool’s maximum liability for that position. Each market’s risk tier can limit leverage, margin, and how much liquidity it can reserve.

| Instructions | What they do |
| --- | --- |
| `open_position`, `add_margin`, `reduce_position`, `close_position` | Open a trade, top up margin, or close shares at a signed quote. |
| `liquidate`, `deleverage_position` | Liquidate against an operator snapshot or cut eligible positions to 1× during reduce-only. |
| `close_market`, `resolve_market`, `settle_position` | Close trading, record the result, and pay out positions. Anyone can submit settlement once the result is recorded. |
| `lp_deposit`, `lp_withdraw`, `faucet` | Mint or redeem LP shares, or claim test USDC. |

The liquidator checks margin against market snapshots, the relayer advances markets and settles positions, and the indexer serves trade and settlement history from confirmed vault events. [System architecture](https://solana-predictions-perps.vercel.app/docs/architecture) · [Program reference](https://solana-predictions-perps.vercel.app/docs/program)

## Devnet proof

On December 3, 2026, a trader opened a 2× YES position on an hourly BTC market with 200 test USDC in margin. The position went through two partial liquidations, was cut to 1× in reduce-only, and settled at zero when YES lost.

| Step | Outcome | Solana Explorer |
| --- | --- | --- |
| Open | 473.18 shares at 84.53¢ | [Open transaction](https://explorer.solana.com/tx/21BSTDaHio5RXTnxtuerUodaVvVaNdTj5KnVxbaKvouqkT7CufPq3QF2wWAcztyv3Jw27DkdhTZDkXUKwew7XW4o?cluster=devnet) |
| First partial liquidation | 202.21 shares left | [First liquidation](https://explorer.solana.com/tx/5o6ZdgJZ5RPEFPYzHhis6oSkEk9fMa9wqzDsrFECj4wK24hmuSDDS1BXAV7eMn3mskeHig5opP57uYLDyxfAUXxD?cluster=devnet) |
| Second partial liquidation | 63.44 shares left | [Second liquidation](https://explorer.solana.com/tx/2MLBc55fcvGuzXoxvhPhoHhGyWrB6ae6JbEgLVZbbsgwofUZuNkjpavqERuhygBGwESChoAADhw1VekmwQ9jzgKw?cluster=devnet) |
| Deleverage | 41.24 fully paid shares left | [Deleverage transaction](https://explorer.solana.com/tx/2exgWboN2dY7XmLQotdDsM9pzRMssFviuEYRFx1FV17itgJRCbrxwvt531wF2t5tRC3ov2Ca7cburGnmbQJYAUoK?cluster=devnet) |
| Settle | 0 test USDC paid out | [Settlement transaction](https://explorer.solana.com/tx/62DZLjBWYsJSSe7i4AqkQGDRkhzGuDu6DfGsACQ3W8zdYYrL7KiGmrNQB1xqNfvLdNec3Z72jzGuegrPDLXvytrr?cluster=devnet) |

## Repository

| Path | What’s in it |
| --- | --- |
| [`app`](app) | Next.js frontend for Markets, Portfolio, Earn, the faucet, and protocol docs. |
| [`programs/vault`](programs/vault) | Anchor vault and LiteSVM tests for trading, risk management, settlement, and liquidity. |
| [`sdk`](sdk) | TypeScript client built on `@solana/kit`, with Codama-generated bindings and shared pricing and risk math. |
| [`services`](services) | Price service, liquidator, relayer, indexer, and shared source adapters. |
| [`scripts`](scripts) | Local startup, devnet bootstrap, market listing, service supervision, and end-to-end checks. |

## Run locally

Requires Node.js 22.12+, pnpm 10, Rust 1.89, Solana CLI 4.x (Agave; tested with 4.4.2, since the program is built for SBPF v3, which 3.x validators reject), and Anchor 1.2.2 installed via AVM. The local validator uses a Solana keypair at `~/.config/solana/id.json` by default. Create one with `solana-keygen new` if you need it.

From a fresh clone, create and sync a local program key, then build the vault and regenerate the SDK for that address. Keep the generated address changes local.

```sh
pnpm install
~/.avm/bin/anchor-1.2.2 keys sync
pnpm build:program
pnpm codegen
pnpm dev:local
```

The script starts the validator, backend services, and web app. Kalshi pricing is paused by default in local runs. Use `DATA_RIGHTS_PAUSED=none pnpm dev:local` to enable live markets. [Local app on port 3000](http://127.0.0.1:3000)

## Tests

```sh
pnpm test
pnpm typecheck
cargo test -p vault
```

Build the vault first for the LiteSVM tests. Run `pnpm e2e` against a running stack with Kalshi data enabled, or start the local stack with `ENABLE_TEST_SOURCE=1 pnpm dev:local` and run `pnpm e2e:simulated` in another terminal.

## Known limits

- The hosted deployment runs on devnet. Test USDC has no monetary value.
- Fresh order book data is required to quote opens and closes. Thin books or stale data can make a side unavailable.
- The vault relies on the operator for market snapshots and outcomes. A separate price signer authorizes execution quotes, and the vault enforces the configured risk rules on-chain.
- Open positions reserve pool liquidity. LP withdrawals are limited to the pool’s free funds.
