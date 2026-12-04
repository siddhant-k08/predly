
use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{Mint, Token, TokenAccount},
};

use crate::{
    constants::*,
    error::VaultError,
    events::*,
    math,
    instructions::risk::snapshot_mark,
    quote::{verify_quote, PriceQuote},
    ops::{
        accrue_borrow, apply_close, book, cover_shortfall, event_i64, fund_insurance, pay_from_vault, pay_into_vault, pay_owner,
        release_position, shrink_position, time_fee,
    },
    state::*,
};


#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,

    pub owner: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = usdc_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + TraderState::INIT_SPACE,
        seeds = [TRADER_SEED, owner.key().as_ref()],
        bump
    )]
    pub trader_state: Box<Account<'info, TraderState>>,

    /// CHECK: the instructions sysvar, where the signed quote's Ed25519 check is read (P1-07).
    #[account(address = solana_sdk_ids::sysvar::instructions::ID)]
    pub instructions: UncheckedAccount<'info>,

    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault, has_one = insurance_vault)]
    pub pool: Box<Account<'info, Pool>>,

    #[account(mut, seeds = [MARKET_SEED, market.market_id.as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,

    #[account(
        init,
        payer = payer,
        space = 8 + Position::INIT_SPACE,
        seeds = [POSITION_SEED, owner.key().as_ref(), market.key().as_ref(), &nonce.to_le_bytes()],
        bump
    )]
    pub position: Box<Account<'info, Position>>,

    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(mut)]
    pub insurance_vault: Box<Account<'info, TokenAccount>>,

    pub usdc_mint: Box<Account<'info, Mint>>,

    #[account(mut, token::mint = usdc_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[allow(clippy::too_many_arguments)]
pub fn handle_open_position(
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
    let now = Clock::get()?.unix_timestamp;
    accrue_borrow(&mut ctx.accounts.pool, now)?;
    let borrow_index = ctx.accounts.pool.borrow_index;
    let config = &ctx.accounts.config;
    let market = &ctx.accounts.market;
    let risk = config.risk(market.risk_tier)?;

    require!(!config.paused, VaultError::Paused);
    require!(
        market.phase(now) == MarketStatus::Active && now < market.close_ts,
        VaultError::MarketClosed
    );
    require!(outcome < market.outcome_count, VaultError::InvalidOutcome);
    math::check_price(price, price_ts, now, config.max_price_age_secs)?;
    require!(
        config.max_open_price == 0 || (price >= config.min_open_price as u64 && price <= config.max_open_price as u64),
        VaultError::OpenPriceOutOfRange
    );
    require!(now <= expiry, VaultError::QuoteExpired);
    let quote = PriceQuote {
        program: crate::ID,
        action: QUOTE_OPEN,
        owner: ctx.accounts.owner.key(),
        market: market.key(),
        position: ctx.accounts.position.key(),
        outcome,
        price,
        max_size: max_notional,
        price_ts,
        expiry,
    };
    verify_quote(&ctx.accounts.instructions, &config.price_signer, &quote)?;
    require!(
        leverage_bps >= BPS as u32 && leverage_bps <= risk.max_leverage_bps,
        VaultError::LeverageTooHigh
    );
    require!(margin_in >= config.min_margin, VaultError::MarginTooLow);

    let o = math::open_amounts(margin_in, leverage_bps, price, config.open_fee_bps)?;
    require!(o.notional <= max_notional, VaultError::QuoteSizeExceeded);
    let trader = &mut ctx.accounts.trader_state;
    require!(nonce > trader.last_nonce, VaultError::NonceReused);
    trader.owner = ctx.accounts.owner.key();
    trader.last_nonce = nonce;
    trader.bump = ctx.bumps.trader_state;

    let pool = &ctx.accounts.pool;
    let free = pool
        .lp_assets
        .checked_sub(pool.reserved)
        .ok_or(error!(VaultError::MathOverflow))?;
    require!(free >= o.max_payout, VaultError::InsufficientPoolLiquidity);
    let market_cap = math::mul_div_floor(pool.lp_assets, risk.market_cap_bps as u64, BPS)?;
    let market_reserved = market
        .reserved
        .checked_add(o.max_payout)
        .ok_or(error!(VaultError::MathOverflow))?;
    require!(market_reserved <= market_cap, VaultError::MarketCapExceeded);
    let side_reserved = market.side_reserved_after(outcome, o.max_payout)?;
    if risk.side_cap_bps > 0 {
        let side_cap = math::mul_div_floor(pool.lp_assets, risk.side_cap_bps as u64, BPS)?;
        require!(side_reserved <= side_cap, VaultError::SideCapExceeded);
    }

    let required = math::entry_margin_bps(
        risk.entry_margin_bps,
        &risk.margin_steps,
        market.close_ts.saturating_sub(now),
        config.oi_margin_start_bps,
        config.oi_margin_addon_bps,
        market_reserved,
        market_cap,
    )?;
    require!(
        (margin_in as u128) * (BPS as u128) >= (o.notional as u128) * (required as u128),
        VaultError::LeverageTooHigh
    );
    require!(
        (o.margin as u128) * (BPS as u128)
            > (o.notional as u128) * (risk.maint_margin_bps as u128),
        VaultError::MarginTooLow
    );
    let floor = math::liq_floor_for(config.liq_floor, risk.liq_floor_entry_bps, price)?;
    require!(
        !math::position_liquidatable(
            o.margin,
            o.open_fee,
            0,
            o.shares,
            price,
            price,
            0,
            risk.maint_margin_bps,
            floor,
        )?,
        VaultError::OpenWouldBeLiquidatable
    );

    pay_into_vault(
        &ctx.accounts.owner_usdc,
        &ctx.accounts.vault,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.owner,
        margin_in,
    )?;

    let pool = &mut ctx.accounts.pool;
    pool.reserved = pool
        .reserved
        .checked_add(o.max_payout)
        .ok_or(error!(VaultError::MathOverflow))?;
    pool.total_margin = pool
        .total_margin
        .checked_add(o.margin)
        .ok_or(error!(VaultError::MathOverflow))?;
    pool.lp_assets = pool
        .lp_assets
        .checked_add(o.open_fee)
        .ok_or(error!(VaultError::MathOverflow))?;
    pool.open_positions = pool
        .open_positions
        .checked_add(1)
        .ok_or(error!(VaultError::MathOverflow))?;
    pool.total_volume = pool.total_volume.saturating_add(o.notional);
    let to_insurance = math::insurance_share(o.open_fee, config.insurance_fee_bps, 0, 0)?;
    fund_insurance(pool, &ctx.accounts.vault, &ctx.accounts.insurance_vault, &ctx.accounts.usdc_mint, to_insurance)?;

    let market = &mut ctx.accounts.market;
    market.reserved = market_reserved;
    market.set_side_reserved(outcome, side_reserved)?;
    market.open_interest = market
        .open_interest
        .checked_add(o.notional)
        .ok_or(error!(VaultError::MathOverflow))?;
    market.open_positions = market
        .open_positions
        .checked_add(1)
        .ok_or(error!(VaultError::MathOverflow))?;

    let position = &mut ctx.accounts.position;
    position.owner = ctx.accounts.owner.key();
    position.market = market.key();
    position.rent_payer = ctx.accounts.payer.key();
    position.nonce = nonce;
    position.outcome = outcome;
    position.bump = ctx.bumps.position;
    position.shares = o.shares;
    position.entry_price = price;
    position.notional = o.notional;
    position.margin = o.margin;
    position.max_payout = o.max_payout;
    position.open_fee = o.open_fee;
    position.holding_fee_paid = 0;
    position.margin_added = 0;
    position.leverage_bps = leverage_bps;
    position.opened_ts = now;
    position.last_fee_ts = now;
    position.borrow_index = borrow_index;
    let at_risk = position.needs_closing()?;
    ctx.accounts.market.track_at_risk(false, at_risk)?;

    emit!(PositionOpened {
        position: position.key(),
        owner: position.owner,
        market: position.market,
        nonce,
        outcome,
        shares: o.shares,
        entry_price: price,
        notional: o.notional,
        margin_in,
        margin: o.margin,
        open_fee: o.open_fee,
        max_payout: o.max_payout,
        leverage_bps,
        price_ts,
        ts: now,
        pool_lp_assets: pool.lp_assets,
        pool_reserved: pool.reserved,
    });
    Ok(())
}


#[derive(Accounts)]
pub struct AddMargin<'info> {
    pub owner: Signer<'info>,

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
        has_one = owner @ VaultError::Unauthorized,
        has_one = market,
    )]
    pub position: Box<Account<'info, Position>>,

    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(mut)]
    pub insurance_vault: Box<Account<'info, TokenAccount>>,

    pub usdc_mint: Box<Account<'info, Mint>>,

    #[account(mut, token::mint = usdc_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_add_margin(ctx: Context<AddMargin>, amount: u64) -> Result<()> {
    require!(amount > 0, VaultError::InvalidAmount);
    let now = Clock::get()?.unix_timestamp;
    require!(ctx.accounts.market.is_trading(now), VaultError::MarketClosed);
    let at_risk_before = ctx.accounts.position.needs_closing()?;
    accrue_borrow(&mut ctx.accounts.pool, now)?;
    let borrow_index = ctx.accounts.pool.borrow_index;

    let position = &ctx.accounts.position;
    let accrued = time_fee(&ctx.accounts.config, &ctx.accounts.pool, position, position.notional, position.max_payout, now)?;
    let funds = position.margin.checked_add(amount).ok_or(error!(VaultError::MathOverflow))?;
    require!(accrued <= funds, VaultError::FeesExceedMargin);

    pay_into_vault(
        &ctx.accounts.owner_usdc,
        &ctx.accounts.vault,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.owner,
        amount,
    )?;

    let pool = &mut ctx.accounts.pool;
    pool.total_margin = pool
        .total_margin
        .checked_add(amount)
        .and_then(|v| v.checked_sub(accrued))
        .ok_or(error!(VaultError::MathOverflow))?;
    pool.lp_assets = pool
        .lp_assets
        .checked_add(accrued)
        .ok_or(error!(VaultError::MathOverflow))?;
    let to_insurance = math::insurance_share(accrued, ctx.accounts.config.insurance_fee_bps, 0, 0)?;
    fund_insurance(pool, &ctx.accounts.vault, &ctx.accounts.insurance_vault, &ctx.accounts.usdc_mint, to_insurance)?;

    let position = &mut ctx.accounts.position;
    position.margin = funds - accrued;
    position.holding_fee_paid = position
        .holding_fee_paid
        .checked_add(accrued)
        .ok_or(error!(VaultError::MathOverflow))?;
    position.margin_added = position
        .margin_added
        .checked_add(amount)
        .ok_or(error!(VaultError::MathOverflow))?;
    position.last_fee_ts = now;
    position.borrow_index = borrow_index;
    let at_risk_after = position.needs_closing()?;
    ctx.accounts.market.track_at_risk(at_risk_before, at_risk_after)?;

    emit!(MarginAdded {
        position: position.key(),
        owner: position.owner,
        market: position.market,
        amount,
        holding_fee: accrued,
        new_margin: position.margin,
        ts: now,
    });
    Ok(())
}


#[derive(Accounts)]
pub struct ClosePosition<'info> {
    pub owner: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = usdc_mint)]
    pub config: Box<Account<'info, Config>>,

    /// CHECK: the instructions sysvar, where the signed quote's Ed25519 check is read (P1-07).
    #[account(address = solana_sdk_ids::sysvar::instructions::ID)]
    pub instructions: UncheckedAccount<'info>,

    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault, has_one = insurance_vault)]
    pub pool: Box<Account<'info, Pool>>,

    #[account(mut, seeds = [MARKET_SEED, market.market_id.as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,

    #[account(
        mut,
        seeds = [POSITION_SEED, position.owner.as_ref(), position.market.as_ref(), &position.nonce.to_le_bytes()],
        bump = position.bump,
        has_one = owner @ VaultError::Unauthorized,
        has_one = market,
        has_one = rent_payer,
        close = rent_payer,
    )]
    pub position: Box<Account<'info, Position>>,

    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(mut)]
    pub insurance_vault: Box<Account<'info, TokenAccount>>,

    pub usdc_mint: Box<Account<'info, Mint>>,

    #[account(mut, token::mint = usdc_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,

    /// CHECK: Receives the position's rent refund; must match `position.rent_payer`.
    #[account(mut)]
    pub rent_payer: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_close_position(
    ctx: Context<ClosePosition>,
    price: u64,
    price_ts: i64,
    max_shares: u64,
    expiry: i64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    accrue_borrow(&mut ctx.accounts.pool, now)?;
    let config = &ctx.accounts.config;
    require!(ctx.accounts.market.is_trading(now), VaultError::MarketClosed);
    math::check_price(price, price_ts, now, config.max_price_age_secs)?;
    require!(now <= expiry, VaultError::QuoteExpired);
    let quote = PriceQuote {
        program: crate::ID,
        action: QUOTE_CLOSE,
        owner: ctx.accounts.owner.key(),
        market: ctx.accounts.market.key(),
        position: ctx.accounts.position.key(),
        outcome: ctx.accounts.position.outcome,
        price,
        max_size: max_shares,
        price_ts,
        expiry,
    };
    verify_quote(&ctx.accounts.instructions, &config.price_signer, &quote)?;
    require!(ctx.accounts.position.shares <= max_shares, VaultError::QuoteSizeExceeded);
    let held_until = ctx
        .accounts
        .position
        .opened_ts
        .checked_add(config.min_hold_secs as i64)
        .ok_or(error!(VaultError::MathOverflow))?;
    require!(now >= held_until, VaultError::HoldTimeNotMet);

    let position = &ctx.accounts.position;
    let accrued = time_fee(config, &ctx.accounts.pool, position, position.notional, position.max_payout, now)?;
    let c = math::close_amounts(
        position.margin,
        position.shares,
        position.entry_price,
        price,
        accrued,
        config.profit_fee_bps,
        config.protocol_share_bps,
    )?;

    apply_close(&mut ctx.accounts.pool, position.margin, &c)?;
    release_position(&mut ctx.accounts.pool, &mut ctx.accounts.market, position)?;
    ctx.accounts.market.track_at_risk(position.needs_closing()?, false)?;
    pay_from_vault(
        &ctx.accounts.vault,
        &ctx.accounts.owner_usdc,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.pool,
        c.to_trader,
    )?;
    let to_insurance = math::insurance_share(
        math::lp_fee_income(c.holding_fee, c.profit_fee, c.to_protocol)?,
        config.insurance_fee_bps,
        0,
        0,
    )?;
    fund_insurance(&mut ctx.accounts.pool, &ctx.accounts.vault, &ctx.accounts.insurance_vault, &ctx.accounts.usdc_mint, to_insurance)?;
    cover_shortfall(
        &mut ctx.accounts.pool,
        &ctx.accounts.vault,
        &ctx.accounts.insurance_vault,
        &ctx.accounts.usdc_mint,
        math::unpaid_loss(position.margin, position.open_fee, position.holding_fee_paid, c.pnl)?,
        position.key(),
        position.market,
        now,
    )?;

    emit!(PositionClosed {
        position: position.key(),
        owner: position.owner,
        market: position.market,
        outcome: position.outcome,
        shares: position.shares,
        entry_price: position.entry_price,
        exit_price: price,
        margin: position.margin,
        pnl: event_i64(c.pnl),
        profit_fee: c.profit_fee,
        holding_fee: c.holding_fee,
        to_trader: c.to_trader,
        to_protocol: c.to_protocol,
        price_ts,
        ts: now,
        pool_lp_assets: ctx.accounts.pool.lp_assets,
        pool_reserved: ctx.accounts.pool.reserved,
    });
    Ok(())
}


#[derive(Accounts)]
pub struct ReducePosition<'info> {
    pub owner: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = usdc_mint)]
    pub config: Box<Account<'info, Config>>,

    /// CHECK: the instructions sysvar, where the signed quote's Ed25519 check is read (P1-14).
    #[account(address = solana_sdk_ids::sysvar::instructions::ID)]
    pub instructions: UncheckedAccount<'info>,

    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault, has_one = insurance_vault)]
    pub pool: Box<Account<'info, Pool>>,

    #[account(mut, seeds = [MARKET_SEED, market.market_id.as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,

    #[account(
        mut,
        seeds = [POSITION_SEED, position.owner.as_ref(), position.market.as_ref(), &position.nonce.to_le_bytes()],
        bump = position.bump,
        has_one = owner @ VaultError::Unauthorized,
        has_one = market,
    )]
    pub position: Box<Account<'info, Position>>,

    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(mut)]
    pub insurance_vault: Box<Account<'info, TokenAccount>>,

    pub usdc_mint: Box<Account<'info, Mint>>,

    #[account(mut, token::mint = usdc_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_reduce_position(
    ctx: Context<ReducePosition>,
    close_shares: u64,
    price: u64,
    price_ts: i64,
    expiry: i64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    accrue_borrow(&mut ctx.accounts.pool, now)?;
    let config = &ctx.accounts.config;
    require!(ctx.accounts.market.is_trading(now), VaultError::MarketClosed);
    math::check_price(price, price_ts, now, config.max_price_age_secs)?;
    require!(now <= expiry, VaultError::QuoteExpired);
    let quote = PriceQuote {
        program: crate::ID,
        action: QUOTE_REDUCE,
        owner: ctx.accounts.owner.key(),
        market: ctx.accounts.market.key(),
        position: ctx.accounts.position.key(),
        outcome: ctx.accounts.position.outcome,
        price,
        max_size: close_shares,
        price_ts,
        expiry,
    };
    verify_quote(&ctx.accounts.instructions, &config.price_signer, &quote)?;
    let held_until = ctx
        .accounts
        .position
        .opened_ts
        .checked_add(config.min_hold_secs as i64)
        .ok_or(error!(VaultError::MathOverflow))?;
    require!(now >= held_until, VaultError::HoldTimeNotMet);

    let position = &ctx.accounts.position;
    let (slice_margin, slice_notional) =
        math::reduce_slice(position.margin, position.shares, position.entry_price, position.notional, close_shares)?;
    let margin_left = position
        .margin
        .checked_sub(slice_margin)
        .ok_or(error!(VaultError::MathOverflow))?;
    require!(margin_left >= config.min_margin, VaultError::ReduceLeavesTooLittle);
    let left_shares = position.shares.checked_sub(close_shares).ok_or(error!(VaultError::MathOverflow))?;
    let slice_payout = position
        .max_payout
        .saturating_sub(math::mul_div_ceil(left_shares, PRICE_SCALE - position.entry_price, PRICE_SCALE)?);
    let accrued = time_fee(config, &ctx.accounts.pool, position, slice_notional, slice_payout, now)?;
    let c = math::close_amounts(
        slice_margin,
        close_shares,
        position.entry_price,
        price,
        accrued,
        config.profit_fee_bps,
        config.protocol_share_bps,
    )?;
    require!(c.pnl >= -(slice_margin as i128), VaultError::PositionInsolvent);
    let shares_before = position.shares;
    let shares_left = shares_before - close_shares;
    let at_risk_before = position.needs_closing()?;

    apply_close(&mut ctx.accounts.pool, slice_margin, &c)?;
    let (new_max_payout, new_notional) = shrink_position(
        &mut ctx.accounts.pool,
        &mut ctx.accounts.market,
        &ctx.accounts.position,
        shares_left,
    )?;
    pay_from_vault(
        &ctx.accounts.vault,
        &ctx.accounts.owner_usdc,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.pool,
        c.to_trader,
    )?;
    let to_insurance = math::insurance_share(
        math::lp_fee_income(c.holding_fee, c.profit_fee, c.to_protocol)?,
        config.insurance_fee_bps,
        0,
        0,
    )?;
    fund_insurance(&mut ctx.accounts.pool, &ctx.accounts.vault, &ctx.accounts.insurance_vault, &ctx.accounts.usdc_mint, to_insurance)?;

    let position = &mut ctx.accounts.position;
    position.shares = shares_left;
    position.margin = margin_left;
    position.notional = new_notional;
    position.max_payout = new_max_payout;
    position.keep_fee_share(shares_before, shares_left)?;
    let at_risk_after = position.needs_closing()?;
    ctx.accounts.market.track_at_risk(at_risk_before, at_risk_after)?;

    emit!(PositionReduced {
        position: position.key(),
        owner: position.owner,
        market: position.market,
        outcome: position.outcome,
        entry_price: position.entry_price,
        exit_price: price,
        shares_closed: close_shares,
        shares_left,
        margin_closed: slice_margin,
        margin_left,
        pnl: event_i64(c.pnl),
        profit_fee: c.profit_fee,
        holding_fee: c.holding_fee,
        to_trader: c.to_trader,
        to_protocol: c.to_protocol,
        price_ts,
        ts: now,
        pool_lp_assets: ctx.accounts.pool.lp_assets,
        pool_reserved: ctx.accounts.pool.reserved,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct Liquidate<'info> {
    #[account(mut)]
    pub keeper: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = usdc_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault, has_one = insurance_vault)]
    pub pool: Box<Account<'info, Pool>>,

    #[account(mut, seeds = [MARKET_SEED, market.market_id.as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,

    #[account(seeds = [MARKET_RISK_SEED, market.key().as_ref()], bump = market_risk.bump, has_one = market)]
    pub market_risk: Box<Account<'info, MarketRisk>>,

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

    /// CHECK: Receives the position's rent refund; must match `position.rent_payer`.
    /// May be the keeper itself (sponsored positions), hence `dup`.
    #[account(mut, dup)]
    pub rent_payer: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,

    #[account(mut, token::mint = usdc_mint)]
    pub keeper_usdc: Option<Box<Account<'info, TokenAccount>>>,
}

pub fn handle_liquidate(ctx: Context<Liquidate>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    accrue_borrow(&mut ctx.accounts.pool, now)?;
    let borrow_index = ctx.accounts.pool.borrow_index;
    let price = snapshot_mark(&ctx.accounts.market_risk, ctx.accounts.position.outcome)?;
    let price_ts = ctx.accounts.market_risk.price_ts;
    let config = &ctx.accounts.config;
    let phase = ctx.accounts.market.phase(now);
    require!(ctx.accounts.market.is_trading(now), VaultError::MarketClosed);
    math::check_price(price, price_ts, now, config.max_price_age_secs)?;

    let risk = config.risk(ctx.accounts.market.risk_tier)?;
    let position = &ctx.accounts.position;
    let accrued = time_fee(config, &ctx.accounts.pool, position, position.notional, position.max_payout, now)?;
    let floor = math::liq_floor_for(config.liq_floor, risk.liq_floor_entry_bps, position.entry_price)?;
    require!(
        math::position_liquidatable(
            position.margin,
            position.open_fee,
            position.holding_fee_paid,
            position.shares,
            position.entry_price,
            price,
            accrued,
            risk.maint_margin_bps,
            floor,
        )?,
        VaultError::NotLiquidatable
    );
    let rule = math::LiquidationRule {
        maint_bps: risk.maint_margin_bps,
        floor,
        partial: config.liq_partial,
        target_bps: risk.liq_target_bps,
        penalty_bps: risk.liq_penalty_bps,
        min_remaining_bps: config.liq_min_remaining_bps,
        min_partial_value: config.liq_min_partial_value,
        profit_fee_bps: config.profit_fee_bps,
        protocol_share_bps: config.protocol_share_bps,
    };
    let l = math::liquidation_amounts(
        position.margin,
        position.shares,
        position.entry_price,
        price,
        accrued,
        &rule,
    )?;
    if phase == MarketStatus::ReduceOnly {
        require!(l.equity <= 0, VaultError::CutNotLiquidate);
    }
    let (shares_before, margin_before) = (position.shares, position.margin);
    let at_risk_before = position.needs_closing()?;

    book(&mut ctx.accounts.pool, l.lp_delta, l.margin_delta, l.to_protocol)?;
    if l.full {
        release_position(&mut ctx.accounts.pool, &mut ctx.accounts.market, &ctx.accounts.position)?;
        pay_owner(
            &ctx.accounts.vault,
            ctx.accounts.owner_usdc.to_account_info(),
            ctx.accounts.owner.to_account_info(),
            &ctx.accounts.usdc_mint,
            &ctx.accounts.pool,
            ctx.accounts.keeper.to_account_info(),
            ctx.accounts.system_program.to_account_info(),
            ctx.accounts.token_program.to_account_info(),
            l.to_trader,
        )?;
    } else {
        let (max_payout, notional) = shrink_position(
            &mut ctx.accounts.pool,
            &mut ctx.accounts.market,
            &ctx.accounts.position,
            l.shares,
        )?;
        let position = &mut ctx.accounts.position;
        position.shares = l.shares;
        position.margin = l.margin;
        position.max_payout = max_payout;
        position.notional = notional;
        position.holding_fee_paid = position
            .holding_fee_paid
            .checked_add(l.holding_fee)
            .ok_or(error!(VaultError::MathOverflow))?;
        position.keep_fee_share(shares_before, l.shares)?;
        position.last_fee_ts = now;
        position.borrow_index = borrow_index;
    }
    let at_risk_after = !l.full && ctx.accounts.position.needs_closing()?;
    ctx.accounts.market.track_at_risk(at_risk_before, at_risk_after)?;

    let to_insurance = math::insurance_share(
        math::lp_fee_income(l.holding_fee, l.profit_fee, l.to_protocol)?,
        config.insurance_fee_bps,
        l.penalty,
        config.insurance_penalty_bps,
    )?;
    fund_insurance(&mut ctx.accounts.pool, &ctx.accounts.vault, &ctx.accounts.insurance_vault, &ctx.accounts.usdc_mint, to_insurance)?;
    if l.full {
        let position = &ctx.accounts.position;
        cover_shortfall(
            &mut ctx.accounts.pool,
            &ctx.accounts.vault,
            &ctx.accounts.insurance_vault,
            &ctx.accounts.usdc_mint,
            math::unpaid_loss(margin_before, position.open_fee, position.holding_fee_paid, l.pnl)?,
            position.key(),
            position.market,
            now,
        )?;
    }

    let reward = match ctx.accounts.keeper_usdc.as_ref() {
        Some(destination) => {
            let pool = &ctx.accounts.pool;
            let reward = math::keeper_reward(
                pool.keeper_reward.amount,
                pool.keeper_reward.cap_bps,
                math::position_value(l.closed_shares, price)?,
                pool.lp_assets.saturating_sub(pool.reserved),
            )?;
            if reward > 0 {
                pay_from_vault(&ctx.accounts.vault, destination, &ctx.accounts.usdc_mint, &ctx.accounts.pool, reward)?;
                let pool = &mut ctx.accounts.pool;
                pool.lp_assets = pool.lp_assets.checked_sub(reward).ok_or(error!(VaultError::MathOverflow))?;
            }
            reward
        }
        None => 0,
    };

    let position = &ctx.accounts.position;
    emit!(PositionLiquidated {
        position: position.key(),
        owner: position.owner,
        market: position.market,
        outcome: position.outcome,
        shares: shares_before,
        entry_price: position.entry_price,
        mark_price: price,
        margin: margin_before,
        equity: event_i64(l.equity),
        bankruptcy_price: l.bankruptcy_price,
        full: l.full,
        shares_closed: l.closed_shares,
        shares_after: l.shares,
        margin_after: l.margin,
        close_price: l.close_price,
        penalty: l.penalty,
        returned: l.to_trader,
        shortfall: l.shortfall,
        profit_fee: l.profit_fee,
        holding_fee: l.holding_fee,
        price_ts,
        ts: now,
        pool_lp_assets: ctx.accounts.pool.lp_assets,
        pool_reserved: ctx.accounts.pool.reserved,
    });
    if reward > 0 {
        emit!(KeeperRewarded {
            keeper: ctx.accounts.keeper.key(),
            position: position.key(),
            market: position.market,
            amount: reward,
            ts: now,
        });
    }
    if l.full {
        let rent_payer = ctx.accounts.rent_payer.to_account_info();
        ctx.accounts.position.close(rent_payer)?;
    }
    Ok(())
}


#[derive(Accounts)]
pub struct DeleveragePosition<'info> {
    pub keeper: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = usdc_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault, has_one = insurance_vault)]
    pub pool: Box<Account<'info, Pool>>,

    #[account(mut, seeds = [MARKET_SEED, market.market_id.as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,

    #[account(seeds = [MARKET_RISK_SEED, market.key().as_ref()], bump = market_risk.bump, has_one = market)]
    pub market_risk: Box<Account<'info, MarketRisk>>,

    #[account(
        mut,
        seeds = [POSITION_SEED, position.owner.as_ref(), position.market.as_ref(), &position.nonce.to_le_bytes()],
        bump = position.bump,
        has_one = market,
    )]
    pub position: Box<Account<'info, Position>>,

    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(mut)]
    pub insurance_vault: Box<Account<'info, TokenAccount>>,

    pub usdc_mint: Box<Account<'info, Mint>>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_deleverage_position(ctx: Context<DeleveragePosition>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    accrue_borrow(&mut ctx.accounts.pool, now)?;
    let borrow_index = ctx.accounts.pool.borrow_index;
    let price = snapshot_mark(&ctx.accounts.market_risk, ctx.accounts.position.outcome)?;
    let price_ts = ctx.accounts.market_risk.price_ts;
    let config = &ctx.accounts.config;
    require!(ctx.accounts.market.phase(now) == MarketStatus::ReduceOnly, VaultError::NotReduceOnly);
    math::check_price(price, price_ts, now, config.max_price_age_secs)?;

    let position = &ctx.accounts.position;
    let accrued = time_fee(config, &ctx.accounts.pool, position, position.notional, position.max_payout, now)?;
    let d = math::deleverage_amounts(
        position.margin,
        position.shares,
        position.entry_price,
        price,
        accrued,
        config.profit_fee_bps,
        config.protocol_share_bps,
    )?;
    require!(d.shares > 0, VaultError::PositionInsolvent);

    let (shares_before, margin_before) = (position.shares, position.margin);
    let at_risk_before = position.needs_closing()?;

    let (new_max_payout, new_notional) = shrink_position(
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
    position.notional = new_notional;
    position.max_payout = new_max_payout;
    position.holding_fee_paid = position
        .holding_fee_paid
        .checked_add(d.holding_fee)
        .ok_or(error!(VaultError::MathOverflow))?;
    position.keep_fee_share(shares_before, d.shares)?;
    position.last_fee_ts = now;
    position.borrow_index = borrow_index;
    position.leverage_bps = BPS as u32;
    let at_risk_after = position.needs_closing()?;
    ctx.accounts.market.track_at_risk(at_risk_before, at_risk_after)?;

    emit!(PositionDeleveraged {
        position: position.key(),
        owner: position.owner,
        market: position.market,
        outcome: position.outcome,
        mark_price: price,
        shares_before,
        shares_after: d.shares,
        margin_before,
        margin_after: d.margin,
        realized_pnl: event_i64(d.pnl),
        profit_fee: d.profit_fee,
        holding_fee: d.holding_fee,
        price_ts,
        ts: now,
        pool_lp_assets: ctx.accounts.pool.lp_assets,
        pool_reserved: ctx.accounts.pool.reserved,
    });
    Ok(())
}


#[derive(Accounts)]
pub struct SettlePosition<'info> {
    #[account(mut)]
    pub settler: Signer<'info>,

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
        has_one = owner,
        has_one = market,
        has_one = rent_payer,
        close = rent_payer,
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

    /// CHECK: Receives the position's rent refund; must match `position.rent_payer`.
    /// May be the settler itself (sponsored positions), hence `dup`.
    #[account(mut, dup)]
    pub rent_payer: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_settle_position(ctx: Context<SettlePosition>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    accrue_borrow(&mut ctx.accounts.pool, now)?;
    let market_status = ctx.accounts.market.status;
    let winning_outcome = ctx.accounts.market.winning_outcome;
    let resolved_ts = ctx.accounts.market.resolved_ts;
    let config = &ctx.accounts.config;
    let position = &ctx.accounts.position;
    let at_risk = position.needs_closing()?;
    require!(
        !(at_risk && market_status == MarketStatus::Settling && ctx.accounts.market.closing_frozen_at > 0),
        VaultError::NeedsClosingProcessing
    );

    let (won, voided, pnl, profit_fee, holding_fee, to_protocol, payout, to_insurance, shortfall) = match market_status {
        MarketStatus::Settling => {
            let won = position.outcome == winning_outcome;
            let accrued = time_fee(config, &ctx.accounts.pool, position, position.notional, position.max_payout, now.min(resolved_ts))?;
            let c = math::close_amounts(
                position.margin,
                position.shares,
                position.entry_price,
                if won { PRICE_SCALE } else { 0 },
                accrued,
                config.profit_fee_bps,
                config.protocol_share_bps,
            )?;
            apply_close(&mut ctx.accounts.pool, position.margin, &c)?;
            let to_insurance = math::insurance_share(
                math::lp_fee_income(c.holding_fee, c.profit_fee, c.to_protocol)?,
                config.insurance_fee_bps,
                0,
                0,
            )?;
            let shortfall = math::unpaid_loss(position.margin, position.open_fee, position.holding_fee_paid, c.pnl)?;
            (won, false, c.pnl, c.profit_fee, c.holding_fee, c.to_protocol, c.to_trader, to_insurance, shortfall)
        }
        MarketStatus::Voided => {
            let pool = &ctx.accounts.pool;
            let refundable = pool
                .lp_assets
                .checked_sub(pool.reserved)
                .and_then(|free| free.checked_add(position.max_payout))
                .ok_or(error!(VaultError::MathOverflow))?;
            let fee_refund = position
                .open_fee
                .checked_add(position.holding_fee_paid)
                .ok_or(error!(VaultError::MathOverflow))?
                .min(refundable);
            let pool = &mut ctx.accounts.pool;
            pool.total_margin = pool
                .total_margin
                .checked_sub(position.margin)
                .ok_or(error!(VaultError::MathOverflow))?;
            pool.lp_assets = pool
                .lp_assets
                .checked_sub(fee_refund)
                .ok_or(error!(VaultError::MathOverflow))?;
            let payout = position
                .margin
                .checked_add(fee_refund)
                .ok_or(error!(VaultError::MathOverflow))?;
            (false, true, 0, 0, 0, 0, payout, 0, 0)
        }
        _ => return err!(VaultError::MarketNotResolved),
    };

    release_position(&mut ctx.accounts.pool, &mut ctx.accounts.market, position)?;
    ctx.accounts.market.track_at_risk(at_risk, false)?;
    pay_owner(
        &ctx.accounts.vault,
        ctx.accounts.owner_usdc.to_account_info(),
        ctx.accounts.owner.to_account_info(),
        &ctx.accounts.usdc_mint,
        &ctx.accounts.pool,
        ctx.accounts.settler.to_account_info(),
        ctx.accounts.system_program.to_account_info(),
        ctx.accounts.token_program.to_account_info(),
        payout,
    )?;
    fund_insurance(&mut ctx.accounts.pool, &ctx.accounts.vault, &ctx.accounts.insurance_vault, &ctx.accounts.usdc_mint, to_insurance)?;
    cover_shortfall(
        &mut ctx.accounts.pool,
        &ctx.accounts.vault,
        &ctx.accounts.insurance_vault,
        &ctx.accounts.usdc_mint,
        shortfall,
        position.key(),
        position.market,
        now,
    )?;
    let market = &mut ctx.accounts.market;
    if market.status == MarketStatus::Settling && market.open_positions == 0 {
        market.status = MarketStatus::Settled;
        emit!(MarketSettled { market: market.key(), ts: now });
    }

    emit!(PositionSettled {
        position: position.key(),
        owner: position.owner,
        market: position.market,
        outcome: position.outcome,
        won,
        voided,
        shares: position.shares,
        entry_price: position.entry_price,
        margin: position.margin,
        pnl: event_i64(pnl),
        profit_fee,
        holding_fee,
        payout,
        to_protocol,
        ts: now,
        pool_lp_assets: ctx.accounts.pool.lp_assets,
        pool_reserved: ctx.accounts.pool.reserved,
    });
    Ok(())
}
