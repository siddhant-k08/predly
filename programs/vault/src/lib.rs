
pub mod constants;
pub mod error;
pub mod events;
pub mod instructions;
pub mod math;
pub mod ops;
pub mod quote;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("K2VByFhCm6LFrGJaTYMiSvancyq4ZvwMERftKaFjYni");

#[program]
pub mod vault {
    use super::*;


    pub fn initialize(ctx: Context<Initialize>, params: ConfigParams) -> Result<()> {
        instructions::initialize::handle_initialize(ctx, params)
    }

    pub fn set_config(ctx: Context<SetConfig>, params: ConfigParams) -> Result<()> {
        instructions::admin::handle_set_config(ctx, params)
    }

    pub fn set_paused(ctx: Context<SetPaused>, paused: bool) -> Result<()> {
        instructions::admin::handle_set_paused(ctx, paused)
    }

    pub fn collect_protocol_fees(ctx: Context<CollectProtocolFees>) -> Result<()> {
        instructions::admin::handle_collect_protocol_fees(ctx)
    }


    pub fn faucet(ctx: Context<Faucet>, amount: u64) -> Result<()> {
        instructions::faucet::handle_faucet(ctx, amount)
    }

    pub fn admin_mint(ctx: Context<AdminMint>, amount: u64) -> Result<()> {
        instructions::faucet::handle_admin_mint(ctx, amount)
    }


    pub fn create_market(
        ctx: Context<CreateMarket>,
        market_id: [u8; 32],
        source: u8,
        source_id: String,
        close_ts: i64,
        reduce_only_ts: i64,
        risk_tier: u8,
    ) -> Result<()> {
        instructions::market::handle_create_market(ctx, market_id, source, source_id, close_ts, reduce_only_ts, risk_tier)
    }

    pub fn close_market(ctx: Context<CloseMarket>) -> Result<()> {
        instructions::market::handle_close_market(ctx)
    }

    pub fn resolve_market(ctx: Context<ResolveMarket>) -> Result<()> {
        instructions::market::handle_resolve_market(ctx)
    }

    pub fn move_reduce_only(ctx: Context<MoveReduceOnly>, reduce_only_ts: i64) -> Result<()> {
        instructions::closing::handle_move_reduce_only(ctx, reduce_only_ts)
    }

    pub fn freeze_closing_snapshot(ctx: Context<FreezeClosingSnapshot>) -> Result<()> {
        instructions::closing::handle_freeze_closing_snapshot(ctx)
    }

    pub fn process_closing(ctx: Context<ProcessClosing>) -> Result<()> {
        instructions::closing::handle_process_closing(ctx)
    }

    pub fn push_snapshot(
        ctx: Context<PushSnapshot>,
        mark: [u64; 2],
        index: [u64; 2],
        price_ts: i64,
        phase: SourcePhase,
    ) -> Result<()> {
        instructions::risk::handle_push_snapshot(ctx, mark, index, price_ts, phase)
    }


    pub fn lp_deposit(
        ctx: Context<LpDeposit>,
        amount: u64,
        min_shares: u64,
        share_price: u64,
        price_ts: i64,
        expiry: i64,
    ) -> Result<()> {
        let quote = instructions::lp::LpQuote { action: QUOTE_LP_DEPOSIT, size: amount, price: share_price, price_ts, expiry };
        instructions::lp::handle_lp_deposit(ctx, amount, min_shares, quote)
    }

    pub fn lp_withdraw(
        ctx: Context<LpWithdraw>,
        shares: u64,
        min_usdc: u64,
        share_price: u64,
        price_ts: i64,
        expiry: i64,
    ) -> Result<()> {
        let quote = instructions::lp::LpQuote { action: QUOTE_LP_WITHDRAW, size: shares, price: share_price, price_ts, expiry };
        instructions::lp::handle_lp_withdraw(ctx, shares, min_usdc, quote)
    }


    #[allow(clippy::too_many_arguments)]
    pub fn open_position(
        ctx: Context<OpenPosition>,
        nonce: u64,
        outcome: u8,
        margin_in: u64,
        leverage_bps: u32,
        price: u64,
        price_ts: i64,
        max_notional: u64,
        expiry: i64,
    ) -> Result<()> {
        instructions::position::handle_open_position(
            ctx,
            nonce,
            outcome,
            margin_in,
            leverage_bps,
            price,
            price_ts,
            max_notional,
            expiry,
        )
    }

    pub fn add_margin(ctx: Context<AddMargin>, amount: u64) -> Result<()> {
        instructions::position::handle_add_margin(ctx, amount)
    }

    pub fn close_position(
        ctx: Context<ClosePosition>,
        price: u64,
        price_ts: i64,
        max_shares: u64,
        expiry: i64,
    ) -> Result<()> {
        instructions::position::handle_close_position(ctx, price, price_ts, max_shares, expiry)
    }

    pub fn liquidate(ctx: Context<Liquidate>) -> Result<()> {
        instructions::position::handle_liquidate(ctx)
    }

    pub fn resize_config(ctx: Context<ResizeConfig>) -> Result<()> {
        instructions::admin::handle_resize_config(ctx)
    }

    pub fn resize_pool(ctx: Context<ResizePool>) -> Result<()> {
        instructions::admin::handle_resize_pool(ctx)
    }

    pub fn upgrade_position(ctx: Context<UpgradePosition>) -> Result<()> {
        instructions::admin::handle_upgrade_position(ctx)
    }

    pub fn set_borrow_curve(ctx: Context<SetBorrowCurve>, curve: BorrowCurve) -> Result<()> {
        instructions::admin::handle_set_borrow_curve(ctx, curve)
    }

    pub fn set_risk_tier(ctx: Context<SetRiskTier>, index: u8, tier: RiskTier) -> Result<()> {
        instructions::admin::handle_set_risk_tier(ctx, index, tier)
    }

    pub fn set_market_tier(ctx: Context<SetMarketTier>, risk_tier: u8) -> Result<()> {
        instructions::admin::handle_set_market_tier(ctx, risk_tier)
    }

    pub fn set_keeper_reward(ctx: Context<SetKeeperReward>, reward: KeeperReward) -> Result<()> {
        instructions::admin::handle_set_keeper_reward(ctx, reward)
    }

    pub fn reduce_position(
        ctx: Context<ReducePosition>,
        close_shares: u64,
        price: u64,
        price_ts: i64,
        expiry: i64,
    ) -> Result<()> {
        instructions::position::handle_reduce_position(ctx, close_shares, price, price_ts, expiry)
    }

    pub fn deleverage_position(ctx: Context<DeleveragePosition>) -> Result<()> {
        instructions::position::handle_deleverage_position(ctx)
    }

    pub fn settle_position(ctx: Context<SettlePosition>) -> Result<()> {
        instructions::position::handle_settle_position(ctx)
    }
}
