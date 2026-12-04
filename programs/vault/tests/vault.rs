
mod common;

#[path = "suite/setup.rs"]
mod setup;

#[path = "suite/lp.rs"]
mod lp;

#[path = "suite/positions.rs"]
mod positions;

#[path = "suite/liquidation.rs"]
mod liquidation;

#[path = "suite/resolution.rs"]
mod resolution;

#[path = "suite/phases.rs"]
mod phases;

#[path = "suite/fair_liquidation.rs"]
mod fair_liquidation;

#[path = "suite/scaled_floor.rs"]
mod scaled_floor;

#[path = "suite/entry_margin.rs"]
mod entry_margin;

#[path = "suite/insurance.rs"]
mod insurance;

#[path = "suite/snapshots.rs"]
mod snapshots;

#[path = "suite/signed_prices.rs"]
mod signed_prices;

#[path = "suite/closing.rs"]
mod closing;

#[path = "suite/side_caps.rs"]
mod side_caps;

#[path = "suite/lp_price.rs"]
mod lp_price;

#[path = "suite/stress.rs"]
mod stress;

#[path = "suite/reduce.rs"]
mod reduce;

#[path = "suite/upgrade.rs"]
mod upgrade;

#[path = "suite/borrow_fee.rs"]
mod borrow_fee;

#[path = "suite/fuzz.rs"]
mod fuzz;

#[path = "suite/open_range.rs"]
mod open_range;

#[path = "suite/payout_account.rs"]
mod payout_account;

#[path = "suite/accounting.rs"]
mod accounting;

#[path = "suite/keepers.rs"]
mod keepers;

#[path = "suite/tiers.rs"]
mod tiers;
