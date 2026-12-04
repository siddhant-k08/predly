use anchor_lang::prelude::*;


#[constant]
pub const CONFIG_SEED: &[u8] = b"config";
#[constant]
pub const POOL_SEED: &[u8] = b"pool";
#[constant]
pub const VAULT_SEED: &[u8] = b"vault";
#[constant]
pub const LP_MINT_SEED: &[u8] = b"lp_mint";
#[constant]
pub const MINT_AUTHORITY_SEED: &[u8] = b"mint_authority";
#[constant]
pub const MARKET_SEED: &[u8] = b"market";
#[constant]
pub const POSITION_SEED: &[u8] = b"position";
#[constant]
pub const FAUCET_SEED: &[u8] = b"faucet";
pub const INSURANCE_SEED: &[u8] = b"insurance";
pub const MARKET_RISK_SEED: &[u8] = b"market_risk";
pub const TRADER_SEED: &[u8] = b"trader";
pub const QUOTE_DOMAIN: &[u8] = b"solpred:quote:v1";
pub const QUOTE_OPEN: u8 = 0;
pub const QUOTE_CLOSE: u8 = 1;
pub const QUOTE_LP_DEPOSIT: u8 = 2;
pub const QUOTE_LP_WITHDRAW: u8 = 3;
pub const QUOTE_REDUCE: u8 = 4;
pub const LP_PRICE_SCALE: u64 = 1_000_000_000_000;


#[constant]
pub const PRICE_SCALE: u64 = 1_000_000;
#[constant]
pub const BPS: u64 = 10_000;
pub const SECONDS_PER_DAY: i64 = 86_400;
pub const USDC_DECIMALS: u8 = 6;


pub const MAX_SOURCE_ID_LEN: usize = 64;
pub const OUTCOME_COUNT: u8 = 2;
pub const NO_OUTCOME: u8 = u8::MAX;
pub const MAX_FUTURE_PRICE_SKEW_SECS: i64 = 60;
pub const MAX_HOLDING_FEE_ELAPSED_SECS: i64 = 10 * 365 * SECONDS_PER_DAY;
pub const VIRTUAL_LP_SHARES: u64 = 1_000_000;
pub const VIRTUAL_LP_ASSETS: u64 = 1_000_000;

pub const SOURCE_POLYMARKET: u8 = 0;
pub const SOURCE_KALSHI: u8 = 1;
pub const SOURCE_MANUAL: u8 = 2;

pub const MAX_LEVERAGE_LIMIT_BPS: u32 = 100_000;
pub const MAX_OPEN_FEE_BPS: u16 = 500;
pub const MAX_PROFIT_FEE_BPS: u16 = 5_000;
pub const MAX_HOLDING_FEE_BPS_PER_DAY: u16 = 100;
pub const MIN_PRICE_AGE_SECS: u16 = 5;
pub const MAX_PRICE_AGE_SECS: u16 = 300;
pub const MAX_LIQ_FLOOR: u32 = 200_000;
pub const MAX_LIQ_FLOOR_ENTRY_BPS: u16 = 5_000;
pub const MAX_MIN_HOLD_SECS: u32 = 3_600;
pub const MARGIN_STEPS: usize = 3;
pub const RISK_TIERS: usize = 3;
pub const MIN_SETTLE_WINDOW_SECS: u32 = 60;
pub const MAX_SETTLE_WINDOW_SECS: u32 = 7 * 86_400;
pub const MIN_CLOSING_WINDOW_SECS: u32 = 60;
pub const MAX_CLOSING_WINDOW_SECS: u32 = 86_400;
pub const BORROW_INDEX_SCALE: u128 = 1_000_000_000_000;
pub const MAX_BORROW_BPS_PER_DAY: u16 = 10_000;
pub const MAX_KEEPER_REWARD: u64 = 10_000_000;
pub const MAX_KEEPER_REWARD_CAP_BPS: u16 = 1_000;
