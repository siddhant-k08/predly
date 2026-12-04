
use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::{self, Create},
    token::{self, Mint, TokenAccount, TransferChecked},
};

use crate::{
    constants::*,
    error::VaultError,
    events::InsuranceDrawn,
    math::{self, apply_delta, CloseAmounts},
    state::{Config, Market, Pool, Position},
};

pub fn pay_from_vault<'info>(
    vault: &Account<'info, TokenAccount>,
    destination: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    pool: &Account<'info, Pool>,
    amount: u64,
) -> Result<()> {
    transfer_from_vault(vault, destination.to_account_info(), mint, pool, amount)
}

#[allow(clippy::too_many_arguments)]
pub fn pay_owner<'info>(
    vault: &Account<'info, TokenAccount>,
    destination: AccountInfo<'info>,
    owner: AccountInfo<'info>,
    mint: &Account<'info, Mint>,
    pool: &Account<'info, Pool>,
    payer: AccountInfo<'info>,
    system_program: AccountInfo<'info>,
    token_program: AccountInfo<'info>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    if destination.data_is_empty() {
        associated_token::create_idempotent(CpiContext::new(
            associated_token::ID,
            Create {
                payer,
                associated_token: destination.clone(),
                authority: owner,
                mint: mint.to_account_info(),
                system_program,
                token_program,
            },
        ))?;
    }
    transfer_from_vault(vault, destination, mint, pool, amount)
}

fn transfer_from_vault<'info>(
    vault: &Account<'info, TokenAccount>,
    destination: AccountInfo<'info>,
    mint: &Account<'info, Mint>,
    pool: &Account<'info, Pool>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let bump = [pool.bump];
    let seeds: &[&[u8]] = &[POOL_SEED, &bump];
    let signer_seeds = &[seeds];
    token::transfer_checked(
        CpiContext::new_with_signer(
            token::ID,
            TransferChecked {
                from: vault.to_account_info(),
                mint: mint.to_account_info(),
                to: destination,
                authority: pool.to_account_info(),
            },
            signer_seeds,
        ),
        amount,
        mint.decimals,
    )
}

pub fn pay_into_vault<'info>(
    source: &Account<'info, TokenAccount>,
    vault: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    authority: &Signer<'info>,
    amount: u64,
) -> Result<()> {
    token::transfer_checked(
        CpiContext::new(
            token::ID,
            TransferChecked {
                from: source.to_account_info(),
                mint: mint.to_account_info(),
                to: vault.to_account_info(),
                authority: authority.to_account_info(),
            },
        ),
        amount,
        mint.decimals,
    )
}

pub fn accrue_borrow(pool: &mut Pool, now: i64) -> Result<()> {
    let curve = pool.borrow;
    if curve.start_ts == 0 {
        return Ok(());
    }
    let from = pool.borrow_index_ts.max(curve.start_ts);
    if now > from {
        let rate = math::borrow_rate_bps_per_day(&curve, math::utilization_bps(pool.reserved, pool.lp_assets));
        pool.borrow_index = math::borrow_index_after(pool.borrow_index, rate, now - from)?;
        pool.borrow_index_ts = now;
    }
    Ok(())
}

pub fn time_fee(config: &Config, pool: &Pool, position: &Position, notional: u64, max_payout: u64, flat_until: i64) -> Result<u64> {
    time_fee_until(config, pool, position, notional, max_payout, flat_until, pool.borrow_index)
}

pub fn time_fee_until(
    config: &Config,
    pool: &Pool,
    position: &Position,
    notional: u64,
    max_payout: u64,
    flat_until: i64,
    borrow_until: u128,
) -> Result<u64> {
    let start = pool.borrow.start_ts;
    let flat_end = if start > 0 { flat_until.min(start) } else { flat_until };
    let flat = math::holding_fee(notional, config.holding_fee_bps_per_day, position.last_fee_ts, flat_end)?;
    let borrow = if start > 0 { math::borrow_fee(max_payout, borrow_until.min(pool.borrow_index), position.borrow_index)? } else { 0 };
    flat.checked_add(borrow).ok_or(error!(VaultError::MathOverflow))
}

pub fn release_position(pool: &mut Pool, market: &mut Market, position: &Position) -> Result<()> {
    pool.reserved = pool
        .reserved
        .checked_sub(position.max_payout)
        .ok_or(error!(VaultError::MathOverflow))?;
    market.reserved = market
        .reserved
        .checked_sub(position.max_payout)
        .ok_or(error!(VaultError::MathOverflow))?;
    market.release_side_reserved(position.outcome, position.max_payout);
    market.open_interest = market
        .open_interest
        .checked_sub(position.notional)
        .ok_or(error!(VaultError::MathOverflow))?;
    market.open_positions = market
        .open_positions
        .checked_sub(1)
        .ok_or(error!(VaultError::MathOverflow))?;
    pool.open_positions = pool
        .open_positions
        .checked_sub(1)
        .ok_or(error!(VaultError::MathOverflow))?;
    Ok(())
}

pub fn shrink_position(pool: &mut Pool, market: &mut Market, position: &Position, shares: u64) -> Result<(u64, u64)> {
    let max_payout = math::mul_div_ceil(shares, PRICE_SCALE - position.entry_price, PRICE_SCALE)?;
    let notional = math::mul_div_floor(shares, position.entry_price, PRICE_SCALE)?;
    let released = position
        .max_payout
        .checked_sub(max_payout)
        .ok_or(error!(VaultError::MathOverflow))?;
    let oi_released = position
        .notional
        .checked_sub(notional)
        .ok_or(error!(VaultError::MathOverflow))?;
    pool.reserved = pool.reserved.checked_sub(released).ok_or(error!(VaultError::MathOverflow))?;
    market.reserved = market.reserved.checked_sub(released).ok_or(error!(VaultError::MathOverflow))?;
    market.release_side_reserved(position.outcome, released);
    market.open_interest = market
        .open_interest
        .checked_sub(oi_released)
        .ok_or(error!(VaultError::MathOverflow))?;
    Ok((max_payout, notional))
}

pub fn book(pool: &mut Pool, lp_delta: i128, margin_delta: i128, to_protocol: u64) -> Result<()> {
    pool.lp_assets = apply_delta(pool.lp_assets, lp_delta)?;
    pool.total_margin = apply_delta(pool.total_margin, margin_delta)?;
    pool.protocol_fees = pool
        .protocol_fees
        .checked_add(to_protocol)
        .ok_or(error!(VaultError::MathOverflow))?;
    Ok(())
}

pub fn apply_close(pool: &mut Pool, margin: u64, c: &CloseAmounts) -> Result<()> {
    pool.total_margin = pool
        .total_margin
        .checked_sub(margin)
        .ok_or(error!(VaultError::MathOverflow))?;
    pool.lp_assets = apply_delta(pool.lp_assets, c.lp_delta)?;
    pool.protocol_fees = pool
        .protocol_fees
        .checked_add(c.to_protocol)
        .ok_or(error!(VaultError::MathOverflow))?;
    Ok(())
}

pub fn fund_insurance<'info>(
    pool: &mut Account<'info, Pool>,
    vault: &Account<'info, TokenAccount>,
    insurance_vault: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    pool.lp_assets = pool
        .lp_assets
        .checked_sub(amount)
        .ok_or(error!(VaultError::MathOverflow))?;
    pool.insurance = pool
        .insurance
        .checked_add(amount)
        .ok_or(error!(VaultError::MathOverflow))?;
    pay_from_vault(vault, insurance_vault, mint, pool, amount)
}

#[allow(clippy::too_many_arguments)]
pub fn cover_shortfall<'info>(
    pool: &mut Account<'info, Pool>,
    market: &mut Account<'info, Market>,
    vault: &Account<'info, TokenAccount>,
    insurance_vault: &Account<'info, TokenAccount>,
    mint: &Account<'info, Mint>,
    shortfall: u64,
    cap: u64,
    position: Pubkey,
    ts: i64,
) -> Result<u64> {
    if shortfall == 0 {
        return Ok(0);
    }
    let drawn = shortfall
        .min(pool.insurance)
        .min(cap.saturating_sub(market.insurance_drawn));
    if drawn > 0 {
        pool.insurance -= drawn;
        pool.lp_assets = pool
            .lp_assets
            .checked_add(drawn)
            .ok_or(error!(VaultError::MathOverflow))?;
        market.insurance_drawn = market
            .insurance_drawn
            .checked_add(drawn)
            .ok_or(error!(VaultError::MathOverflow))?;
        pay_from_vault(insurance_vault, vault, mint, pool, drawn)?;
    }
    emit!(InsuranceDrawn {
        position,
        market: market.key(),
        shortfall,
        drawn,
        insurance_after: pool.insurance,
        ts,
    });
    Ok(drawn)
}

pub fn event_i64(v: i128) -> i64 {
    i64::try_from(v).unwrap_or(if v > 0 { i64::MAX } else { i64::MIN })
}
