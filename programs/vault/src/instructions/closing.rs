
use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{Mint, Token, TokenAccount},
};

use crate::{
    constants::*,
    error::VaultError,
    events::{ClosingProcessed, ClosingSnapshotFrozen, MarketSettled, ReduceOnlyMoved},
    math,
    ops::{accrue_borrow, apply_close, book, cover_shortfall, fund_insurance, pay_owner, release_position, shrink_position, time_fee_until},
    state::*,
};


#[derive(Accounts)]
pub struct MoveReduceOnly<'info> {
    pub operator: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = operator @ VaultError::Unauthorized)]
    pub config: Box<Account<'info, Config>>,

    #[account(mut, seeds = [MARKET_SEED, market.market_id.as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
}

pub fn handle_move_reduce_only(ctx: Context<MoveReduceOnly>, reduce_only_ts: i64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let market = &mut ctx.accounts.market;
    require!(market.status == MarketStatus::Active, VaultError::MarketClosed);
    let to = reduce_only_ts.max(now);
    require!(to < market.reduce_only_ts, VaultError::ReduceOnlyNotEarlier);
    let from = market.reduce_only_ts;
    market.reduce_only_ts = to;
    emit!(ReduceOnlyMoved { market: market.key(), from, to, ts: now });
    Ok(())
}


#[derive(Accounts)]
pub struct FreezeClosingSnapshot<'info> {
    pub operator: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = operator @ VaultError::Unauthorized)]
    pub config: Box<Account<'info, Config>>,

    #[account(mut, seeds = [MARKET_SEED, market.market_id.as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,

    #[account(seeds = [MARKET_RISK_SEED, market.key().as_ref()], bump = market_risk.bump, has_one = market)]
    pub market_risk: Box<Account<'info, MarketRisk>>,

    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Option<Box<Account<'info, Pool>>>,
}

pub fn handle_freeze_closing_snapshot(ctx: Context<FreezeClosingSnapshot>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let config = &ctx.accounts.config;
    let risk = &ctx.accounts.market_risk;
    let market = &mut ctx.accounts.market;
    require!(
        matches!(market.status, MarketStatus::Active | MarketStatus::Closed),
        VaultError::MarketAlreadyResolved
    );
    require!(
        market.status == MarketStatus::Closed || now >= market.reduce_only_ts,
        VaultError::MarketStillOpen
    );
    require!(market.closing_frozen_at == 0, VaultError::ClosingAlreadyFrozen);
    require!(!risk.phase.is_final(), VaultError::SnapshotHasResult);
    for mark in risk.mark {
        require!(mark > 0, VaultError::InvalidPrice);
        math::check_price(mark, risk.price_ts, now, config.max_price_age_secs)?;
    }
    market.closing_mark = risk.mark;
    market.closing_price_ts = risk.price_ts;
    market.closing_frozen_at = now;
    if let Some(pool) = ctx.accounts.pool.as_deref_mut() {
        accrue_borrow(pool, now)?;
        market.frozen_borrow_index = pool.borrow_index;
    }
    emit!(ClosingSnapshotFrozen {
        market: market.key(),
        mark: risk.mark,
        price_ts: risk.price_ts,
        window_ends: now.saturating_add(config.closing_window_secs as i64),
        at_risk_positions: market.at_risk_positions,
        ts: now,
    });
    Ok(())
}


#[derive(Accounts)]
pub struct ProcessClosing<'info> {
    #[account(mut)]
    pub processor: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = usdc_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault, has_one = insurance_vault)]
    pub pool: Box<Account<'info, Pool>>,

    #[account(mut, seeds = [MARKET_SEED, market.market_id.as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,

    #[account(
        mut,
        seeds = [POSITION_SEED, position.owner.as_ref(), position.market.as_ref(), &position.nonce.to_le_bytes()],
        bump = position.bump,
        has_one = market,
        has_one = owner,
        has_one = rent_payer,
    )]
    pub position: Box<Account<'info, Position>>,

    /// CHECK: The position owner; only used to derive and own the payout account.
    pub owner: UncheckedAccount<'info>,

    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(mut)]
    pub insurance_vault: Box<Account<'info, TokenAccount>>,

    pub usdc_mint: Box<Account<'info, Mint>>,

    /// CHECK: The owner's associated USDC account. A payout goes there whatever its owner field says, and it is created when a payout is due and it is missing.
    #[account(
        mut,
        seeds = [owner.key().as_ref(), token_program.key().as_ref(), usdc_mint.key().as_ref()],
        bump,
        seeds::program = anchor_spl::associated_token::ID,
    )]
    pub owner_usdc: UncheckedAccount<'info>,

    /// CHECK: Receives the position's rent refund when it closes; must match
    /// `position.rent_payer`. May be the processor itself, hence `dup`.
    #[account(mut, dup)]
    pub rent_payer: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_process_closing(ctx: Context<ProcessClosing>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    accrue_borrow(&mut ctx.accounts.pool, now)?;
    let borrow_index = ctx.accounts.pool.borrow_index;
    let config = &ctx.accounts.config;
    let market = &ctx.accounts.market;
    require!(market.closing_frozen_at > 0, VaultError::ClosingNotFrozen);
    require!(market.status != MarketStatus::Voided, VaultError::MarketAlreadyResolved);
    require!(
        ctx.accounts.processor.key() == config.operator
            || now >= market.closing_frozen_at.saturating_add(config.closing_window_secs as i64),
        VaultError::ClosingWindowOpen
    );
    let position = &ctx.accounts.position;
    require!(position.needs_closing()?, VaultError::NotAtRisk);
    let mark = market
        .closing_mark
        .get(position.outcome as usize)
        .copied()
        .ok_or(error!(VaultError::InvalidOutcome))?;
    let fee_end = market.closing_frozen_at;
    let borrow_end = market.frozen_borrow_index.min(borrow_index);
    let accrued = time_fee_until(config, &ctx.accounts.pool, position, position.notional, position.max_payout, fee_end, borrow_end)?;
    let eq = math::equity(position.margin, math::pnl(position.shares, position.entry_price, mark)?, accrued);
    let cut = if eq > 0 {
        let d = math::deleverage_amounts(
            position.margin,
            position.shares,
            position.entry_price,
            mark,
            accrued,
            config.profit_fee_bps,
            config.protocol_share_bps,
        )?;
        (d.shares > 0).then_some(d)
    } else {
        None
    };
    let (shares_before, margin_before) = (position.shares, position.margin);
    let (owner, outcome, position_key) = (position.owner, position.outcome, position.key());

    let (cut_to_1x, shares_after, margin_after, payout, unpaid) = if let Some(d) = cut {
        let (max_payout, notional) = shrink_position(
            &mut ctx.accounts.pool,
            &mut ctx.accounts.market,
            &ctx.accounts.position,
            d.shares,
        )?;
        book(&mut ctx.accounts.pool, d.lp_delta, d.margin_delta, d.to_protocol)?;
        let to_insurance = math::insurance_share(
            math::lp_fee_income(d.holding_fee, d.profit_fee, d.to_protocol)?,
            config.insurance_fee_bps,
            0,
            0,
        )?;
        fund_insurance(&mut ctx.accounts.pool, &ctx.accounts.vault, &ctx.accounts.insurance_vault, &ctx.accounts.usdc_mint, to_insurance)?;
        let position = &mut ctx.accounts.position;
        position.shares = d.shares;
        position.margin = d.margin;
        position.notional = notional;
        position.max_payout = max_payout;
        position.holding_fee_paid = position
            .holding_fee_paid
            .checked_add(d.holding_fee)
            .ok_or(error!(VaultError::MathOverflow))?;
        position.keep_fee_share(shares_before, d.shares)?;
        position.last_fee_ts = position.last_fee_ts.max(fee_end);
        position.borrow_index = position.borrow_index.max(borrow_end);
        position.leverage_bps = BPS as u32;
        let still = position.needs_closing()?;
        ctx.accounts.market.track_at_risk(true, still)?;
        (true, d.shares, d.margin, 0, 0)
    } else {
        let p = &ctx.accounts.position;
        let c = math::close_amounts(
            p.margin,
            p.shares,
            p.entry_price,
            mark,
            accrued,
            config.profit_fee_bps,
            config.protocol_share_bps,
        )?;
        let unpaid = math::unpaid_loss(p.margin, p.open_fee, p.holding_fee_paid, c.pnl)?;
        apply_close(&mut ctx.accounts.pool, p.margin, &c)?;
        release_position(&mut ctx.accounts.pool, &mut ctx.accounts.market, &ctx.accounts.position)?;
        ctx.accounts.market.track_at_risk(true, false)?;
        pay_owner(
            &ctx.accounts.vault,
            ctx.accounts.owner_usdc.to_account_info(),
            ctx.accounts.owner.to_account_info(),
            &ctx.accounts.usdc_mint,
            &ctx.accounts.pool,
            ctx.accounts.processor.to_account_info(),
            ctx.accounts.system_program.to_account_info(),
            ctx.accounts.token_program.to_account_info(),
            c.to_trader,
        )?;
        let to_insurance = math::insurance_share(
            math::lp_fee_income(c.holding_fee, c.profit_fee, c.to_protocol)?,
            config.insurance_fee_bps,
            0,
            0,
        )?;
        fund_insurance(&mut ctx.accounts.pool, &ctx.accounts.vault, &ctx.accounts.insurance_vault, &ctx.accounts.usdc_mint, to_insurance)?;
        let cap = ctx.accounts.config.risk(ctx.accounts.market.risk_tier)?.insurance_cap;
        cover_shortfall(
            &mut ctx.accounts.pool,
            &mut ctx.accounts.market,
            &ctx.accounts.vault,
            &ctx.accounts.insurance_vault,
            &ctx.accounts.usdc_mint,
            unpaid,
            cap,
            position_key,
            now,
        )?;
        (false, 0, 0, c.to_trader, unpaid)
    };

    let market = &mut ctx.accounts.market;
    if !cut_to_1x && market.status == MarketStatus::Settling && market.open_positions == 0 {
        market.status = MarketStatus::Settled;
        emit!(MarketSettled { market: market.key(), ts: now });
    }
    emit!(ClosingProcessed {
        position: position_key,
        owner,
        market: market.key(),
        outcome,
        processor: ctx.accounts.processor.key(),
        mark,
        cut: cut_to_1x,
        shares_before,
        shares_after,
        margin_before,
        margin_after,
        payout,
        unpaid_loss: unpaid,
        at_risk_positions: market.at_risk_positions,
        ts: now,
    });
    if !cut_to_1x {
        let rent_payer = ctx.accounts.rent_payer.to_account_info();
        ctx.accounts.position.close(rent_payer)?;
    }
    Ok(())
}
