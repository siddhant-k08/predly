# Leverage Markets

Trade YES or NO on prediction markets with up to 4× leverage on Solana devnet. Prices come from Kalshi order books. A shared liquidity pool backs each position, and the vault settles trades on-chain in devnet test USDC.

[Open the app](https://solana-predictions-perps.vercel.app) · [Docs](https://solana-predictions-perps.vercel.app/docs) · [Devnet program](https://explorer.solana.com/address/K2VByFhCm6LFrGJaTYMiSvancyq4ZvwMERftKaFjYni?cluster=devnet)

## Run locally

Requires Node.js 22.12+, pnpm 10, Rust 1.89, Solana CLI 3.x, and Anchor 1.2.2 installed via AVM.

```sh
pnpm install
pnpm build:program
pnpm dev:local
```

Open [localhost:3000](http://127.0.0.1:3000). Local runs pause Kalshi by default. To enable live markets, start the stack with `DATA_RIGHTS_PAUSED=none pnpm dev:local`.

## Tests

```sh
pnpm test
pnpm typecheck
cargo test -p vault
```

[Architecture](https://solana-predictions-perps.vercel.app/docs/architecture) · [Deployment guide](docs/DEPLOY.md)
