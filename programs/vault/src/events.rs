use anchor_lang::prelude::*;

use crate::state::{MarketStatus, RiskTier, SourcePhase};

#[event]
pub struct PositionOpened {
    pub position: Pubkey,
    pub owner: Pubkey,
    pub market: Pubkey,
    pub nonce: u64,
    pub outcome: u8,
    pub shares: u64,
    pub entry_price: u64,
    pub notional: u64,
    pub margin_in: u64,
    pub margin: u64,
    pub open_fee: u64,
    pub max_payout: u64,
    pub leverage_bps: u32,
    pub price_ts: i64,
    pub ts: i64,
    pub pool_lp_assets: u64,
    pub pool_reserved: u64,
}

#[event]
pub struct MarginAdded {
    pub position: Pubkey,
    pub owner: Pubkey,
    pub market: Pubkey,
    pub amount: u64,
    pub holding_fee: u64,
    pub new_margin: u64,
    pub ts: i64,
}

#[event]
pub struct PositionClosed {
    pub position: Pubkey,
    pub owner: Pubkey,
    pub market: Pubkey,
    pub outcome: u8,
    pub shares: u64,
    pub entry_price: u64,
    pub exit_price: u64,
    pub margin: u64,
    pub pnl: i64,
    pub profit_fee: u64,
    pub holding_fee: u64,
    pub to_trader: u64,
    pub to_protocol: u64,
    pub price_ts: i64,
    pub ts: i64,
    pub pool_lp_assets: u64,
    pub pool_reserved: u64,
}

#[event]
pub struct PositionLiquidated {
    pub position: Pubkey,
    pub owner: Pubkey,
    pub market: Pubkey,
    pub outcome: u8,
    pub shares: u64,
    pub entry_price: u64,
    pub mark_price: u64,
    pub margin: u64,
    pub equity: i64,
    pub bankruptcy_price: u64,
    pub full: bool,
    pub shares_closed: u64,
    pub shares_after: u64,
    pub margin_after: u64,
    pub close_price: u64,
    pub penalty: u64,
    pub returned: u64,
    pub shortfall: u64,
    pub profit_fee: u64,
    pub holding_fee: u64,
    pub price_ts: i64,
    pub ts: i64,
    pub pool_lp_assets: u64,
    pub pool_reserved: u64,
}

#[event]
pub struct MarketCreated {
    pub market: Pubkey,
    pub market_id: [u8; 32],
    pub source: u8,
    pub source_id: String,
    pub close_ts: i64,
    pub reduce_only_ts: i64,
    pub ts: i64,
}

#[event]
pub struct MarketClosed {
    pub market: Pubkey,
    pub ts: i64,
}

#[event]
pub struct MarketResolved {
    pub market: Pubkey,
    pub status: MarketStatus,
    pub winning_outcome: u8,
    pub open_positions: u32,
    pub settle_deadline: i64,
    pub ts: i64,
}

#[event]
pub struct MarketSettled {
    pub market: Pubkey,
    pub ts: i64,
}

#[event]
pub struct PositionReduced {
    pub position: Pubkey,
    pub owner: Pubkey,
    pub market: Pubkey,
    pub outcome: u8,
    pub entry_price: u64,
    pub exit_price: u64,
    pub shares_closed: u64,
    pub shares_left: u64,
    pub margin_closed: u64,
    pub margin_left: u64,
    pub pnl: i64,
    pub profit_fee: u64,
    pub holding_fee: u64,
    pub to_trader: u64,
    pub to_protocol: u64,
    pub price_ts: i64,
    pub ts: i64,
    pub pool_lp_assets: u64,
    pub pool_reserved: u64,
}

#[event]
pub struct PositionDeleveraged {
    pub position: Pubkey,
    pub owner: Pubkey,
    pub market: Pubkey,
    pub outcome: u8,
    pub mark_price: u64,
    pub shares_before: u64,
    pub shares_after: u64,
    pub margin_before: u64,
    pub margin_after: u64,
    pub realized_pnl: i64,
    pub profit_fee: u64,
    pub holding_fee: u64,
    pub price_ts: i64,
    pub ts: i64,
    pub pool_lp_assets: u64,
    pub pool_reserved: u64,
}

#[event]
pub struct PositionSettled {
    pub position: Pubkey,
    pub owner: Pubkey,
    pub market: Pubkey,
    pub outcome: u8,
    pub won: bool,
    pub voided: bool,
    pub shares: u64,
    pub entry_price: u64,
    pub margin: u64,
    pub pnl: i64,
    pub profit_fee: u64,
    pub holding_fee: u64,
    pub payout: u64,
    pub to_protocol: u64,
    pub ts: i64,
    pub pool_lp_assets: u64,
    pub pool_reserved: u64,
}

#[event]
pub struct LpDeposited {
    pub owner: Pubkey,
    pub amount: u64,
    pub shares: u64,
    pub lp_assets: u64,
    pub lp_supply: u64,
    pub ts: i64,
}

#[event]
pub struct LpWithdrawn {
    pub owner: Pubkey,
    pub amount: u64,
    pub shares: u64,
    pub lp_assets: u64,
    pub lp_supply: u64,
    pub ts: i64,
}

#[event]
pub struct RiskTierSet {
    pub index: u8,
    pub tier: RiskTier,
    pub ts: i64,
}

#[event]
pub struct MarketTierSet {
    pub market: Pubkey,
    pub risk_tier: u8,
    pub ts: i64,
}

#[event]
pub struct KeeperRewarded {
    pub keeper: Pubkey,
    pub position: Pubkey,
    pub market: Pubkey,
    pub amount: u64,
    pub ts: i64,
}

#[event]
pub struct FaucetMinted {
    pub user: Pubkey,
    pub amount: u64,
    pub minted_today: u64,
    pub ts: i64,
}

#[event]
pub struct ReduceOnlyMoved {
    pub market: Pubkey,
    pub from: i64,
    pub to: i64,
    pub ts: i64,
}

#[event]
pub struct ClosingSnapshotFrozen {
    pub market: Pubkey,
    pub mark: [u64; 2],
    pub price_ts: i64,
    pub window_ends: i64,
    pub at_risk_positions: u32,
    pub ts: i64,
}

#[event]
pub struct ClosingProcessed {
    pub position: Pubkey,
    pub owner: Pubkey,
    pub market: Pubkey,
    pub outcome: u8,
    pub processor: Pubkey,
    pub mark: u64,
    pub cut: bool,
    pub shares_before: u64,
    pub shares_after: u64,
    pub margin_before: u64,
    pub margin_after: u64,
    pub payout: u64,
    pub unpaid_loss: u64,
    pub at_risk_positions: u32,
    pub ts: i64,
}

#[event]
pub struct SnapshotPushed {
    pub market: Pubkey,
    pub mark: [u64; 2],
    pub index: [u64; 2],
    pub price_ts: i64,
    pub phase: SourcePhase,
    pub ts: i64,
}

#[event]
pub struct InsuranceDrawn {
    pub position: Pubkey,
    pub market: Pubkey,
    pub shortfall: u64,
    pub drawn: u64,
    pub insurance_after: u64,
    pub ts: i64,
}

#[event]
pub struct ProtocolFeesCollected {
    pub treasury: Pubkey,
    pub amount: u64,
    pub ts: i64,
}

#[event]
pub struct PausedSet {
    pub paused: bool,
    pub by: Pubkey,
    pub ts: i64,
}

#[event]
pub struct ConfigUpdated {
    pub operator: Pubkey,
    pub treasury: Pubkey,
    pub ts: i64,
}
