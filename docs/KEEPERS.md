# Running a keeper

**Applies after the next program upgrade; the program on devnet today still limits liquidations and cuts to the operator.**

Any wallet can run the vault's risk and time-based steps. The program checks each one itself, so a keeper cannot choose a price: liquidations and cuts use the market's on-chain price snapshot, which only the operator can write and which must be no older than the config's `max_price_age_secs` (30 s on devnet).

| Step | Who | When it is accepted | Instruction | Reward |
| --- | --- | --- | --- | --- |
| Liquidate | anyone | the position is liquidatable at the market's current snapshot | `liquidate` | yes, see below |
| Cut to 1x | anyone | the market is reduce-only and the position is leveraged with equity left | `deleverage_position` | none |
| Close a market | anyone after `close_ts`; the operator at any time while trading | the market is still trading | `close_market` | none |
| Process closing | the operator first; anyone once the closing window (`closing_window_secs`) has passed | after the closing snapshot is frozen | `process_closing` | none |
| Settle | anyone | the market has resolved or been voided | `settle_position` | none |

The operator keeps the steps that need outside information: price snapshots (`push_snapshot`), listing markets, moving reduce-only earlier when the source closes early, freezing the closing marks and recording results.

## Liquidation reward

Pass your devnet test USDC token account as `keeper_usdc` to be paid. The reward is the smallest of:

- the pool's `keeper_reward.amount` (at most 10 devnet test USDC),
- `keeper_reward.cap_bps` of the value liquidated (shares closed × mark; at most 10%),
- the pool's free liquidity (LP assets minus reserved payouts).

It is paid from LP assets and recorded in a `KeeperRewarded` event. Without `keeper_usdc`, nothing is paid; the protocol's own liquidator works that way. The admin sets both numbers with `set_keeper_reward`; they start at 0.

A partial liquidation lifts the rest of the position back to its target at the same snapshot, so a second liquidation at that snapshot is refused. There is no per-slot limit beyond that.

## Running one

The protocol's liquidator, `services/liquidator`, is a complete example. With the SDK:

1. Read open positions (`fetchPositions`) and the program config (`loadProtocol`).
2. For each market, read its snapshot account (seeds `market_risk` + market) and check `vaultMath.positionLiquidatable` with the snapshot's mark for the position's side and the holding fee accrued so far.
3. Send `liquidateIx(protocol, { keeper, position, keeperUsdc })`. If the snapshot is older than the price-age limit, wait for the operator's next one.
