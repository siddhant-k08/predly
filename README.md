# Predly

Leveraged YES/NO trading on Kalshi prediction markets, built on Solana. You can take up to 4× on either side. A shared liquidity pool is the counterparty, and an Anchor vault holds the collateral and pays out on-chain. It runs on devnet with test USDC.

[App](https://predly-sol.vercel.app) · [Docs](https://predly-sol.vercel.app/docs) · [Program on Explorer](https://explorer.solana.com/address/K2VByFhCm6LFrGJaTYMiSvancyq4ZvwMERftKaFjYni?cluster=devnet)

## Why

Buying a prediction market share ties up its full cost until you sell or the event resolves. Leverage gets you more shares for the same money. The hard part is that a share can end at zero, so the protocol has to hold enough to pay winners and deal with losing positions before the result.

## Trying it

Connect a devnet wallet, or create a burner wallet in the browser. Get test USDC from the [faucet](https://predly-sol.vercel.app/faucet). The app pays transaction fees and account rent.

Pick a [market](https://predly-sol.vercel.app/market), choose YES or NO, and set your margin and leverage. You see the price, fees and liquidation price before you sign. While the market is trading you can add margin or close part or all of the position from Portfolio.

To take the other side, deposit into the pool on the [Earn](https://predly-sol.vercel.app/earn) page. LPs get a share of fees and carry traders' gains and losses.

## How it works

**Pricing.** The price service reads both sides of the Kalshi order book. Each side's mark starts from the average price of selling $500 into its bids and is then smoothed. Execution quotes also account for your trade size. The service signs each quote, and the program verifies that signature before filling.

**Reserves.** Opening a position reserves the most the pool could owe on it. Each market has a risk tier that can limit leverage, margin and how much of the pool it can use.

**Risk.** A position that runs low on margin is partly or fully liquidated. As the close approaches, entry margin goes up, and in the final reduce-only phase leveraged positions are cut to 1×.

**Settlement.** A winning share pays 1 USDC and a losing share pays nothing, with fees taken into account. Once the result is recorded, anyone can submit settlement.

**Services.** The liquidator watches margin, the relayer moves markets through their lifecycle and settles positions, and the indexer serves history from vault events.

More in the docs: [pricing](https://predly-sol.vercel.app/docs/pricing), [architecture](https://predly-sol.vercel.app/docs/architecture), [program reference](https://predly-sol.vercel.app/docs/program).

## Example position

A 2× YES on an hourly BTC market with 200 USDC margin, on December 3, 2026:

| Step | Result | Transaction |
| --- | --- | --- |
| Open | 473.18 shares at 84.53¢ | [View](https://explorer.solana.com/tx/21BSTDaHio5RXTnxtuerUodaVvVaNdTj5KnVxbaKvouqkT7CufPq3QF2wWAcztyv3Jw27DkdhTZDkXUKwew7XW4o?cluster=devnet) |
| Partial liquidation | 202.21 shares left | [View](https://explorer.solana.com/tx/5o6ZdgJZ5RPEFPYzHhis6oSkEk9fMa9wqzDsrFECj4wK24hmuSDDS1BXAV7eMn3mskeHig5opP57uYLDyxfAUXxD?cluster=devnet) |
| Second partial liquidation | 63.44 shares left | [View](https://explorer.solana.com/tx/2MLBc55fcvGuzXoxvhPhoHhGyWrB6ae6JbEgLVZbbsgwofUZuNkjpavqERuhygBGwESChoAADhw1VekmwQ9jzgKw?cluster=devnet) |
| Cut to 1× | 41.24 shares left | [View](https://explorer.solana.com/tx/2exgWboN2dY7XmLQotdDsM9pzRMssFviuEYRFx1FV17itgJRCbrxwvt531wF2t5tRC3ov2Ca7cburGnmbQJYAUoK?cluster=devnet) |
| Settle | YES lost, paid 0 | [View](https://explorer.solana.com/tx/62DZLjBWYsJSSe7i4AqkQGDRkhzGuDu6DfGsACQ3W8zdYYrL7KiGmrNQB1xqNfvLdNec3Z72jzGuegrPDLXvytrr?cluster=devnet) |

## Code

| Path | Contents |
| --- | --- |
| [`programs/vault`](programs/vault) | Anchor program, tested with LiteSVM |
| [`sdk`](sdk) | TypeScript client (`@solana/kit`, Codama) and the pricing and risk math |
| [`services`](services) | Price service, liquidator, relayer, indexer |
| [`app`](app) | Next.js frontend and protocol docs |
| [`scripts`](scripts) | Local stack, devnet setup, end-to-end tests |

## Running locally

You need Node 22.12+, pnpm 10, Rust 1.89, Anchor 1.2.2 (via AVM) and Solana CLI 4.x. The program targets SBPF v3, so 3.x validators reject it. The local validator expects a keypair at `~/.config/solana/id.json`.

```sh
pnpm install
~/.avm/bin/anchor-1.2.2 keys sync
pnpm build:program
pnpm codegen
pnpm dev:local
```

Then open http://127.0.0.1:3000. `keys sync` changes the program address in the source, so don't commit that.

Kalshi data is off by default locally. Turn it on with `DATA_RIGHTS_PAUSED=none pnpm dev:local`.

## Tests

```sh
pnpm test
pnpm typecheck
cargo test -p vault   # after pnpm build:program
```

`pnpm e2e` runs against a live local stack with Kalshi data on. Without Kalshi, start the stack with `ENABLE_TEST_SOURCE=1 pnpm dev:local` and run `pnpm e2e:simulated`.

## Limitations

- Devnet only. Test USDC has no value.
- The operator is trusted for market snapshots, outcomes and liquidations.
- If a Kalshi book is thin or stale, you may not be able to open or close.
- LPs can only withdraw funds that aren't reserved for open positions.
