
use anchor_lang::prelude::*;

use crate::{constants::*, error::VaultError, state::{BorrowCurve, MarginStep}};

fn to_u64(v: u128) -> Result<u64> {
    u64::try_from(v).map_err(|_| error!(VaultError::MathOverflow))
}

fn i128_to_u64(v: i128) -> Result<u64> {
    u64::try_from(v).map_err(|_| error!(VaultError::MathOverflow))
}

pub fn mul_div_floor(a: u64, b: u64, d: u64) -> Result<u64> {
    require!(d != 0, VaultError::MathOverflow);
    to_u64((a as u128) * (b as u128) / (d as u128))
}

pub fn mul_div_ceil(a: u64, b: u64, d: u64) -> Result<u64> {
    require!(d != 0, VaultError::MathOverflow);
    to_u64(((a as u128) * (b as u128)).div_ceil(d as u128))
}

pub fn apply_delta(value: u64, delta: i128) -> Result<u64> {
    let next = (value as i128)
        .checked_add(delta)
        .ok_or(error!(VaultError::MathOverflow))?;
    i128_to_u64(next)
}

pub fn check_price(price: u64, price_ts: i64, now: i64, max_age_secs: u16) -> Result<()> {
    require!(price <= PRICE_SCALE, VaultError::InvalidPrice);
    require!(
        price_ts <= now.saturating_add(MAX_FUTURE_PRICE_SKEW_SECS),
        VaultError::StalePrice
    );
    require!(
        now.saturating_sub(price_ts) <= max_age_secs as i64,
        VaultError::StalePrice
    );
    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct OpenAmounts {
    pub notional: u64,
    pub open_fee: u64,
    pub margin: u64,
    pub shares: u64,
    pub max_payout: u64,
}

pub fn open_amounts(
    margin_in: u64,
    leverage_bps: u32,
    price: u64,
    open_fee_bps: u16,
) -> Result<OpenAmounts> {
    require!(price > 0 && price < PRICE_SCALE, VaultError::InvalidPrice);
    let notional = mul_div_floor(margin_in, leverage_bps as u64, BPS)?;
    let open_fee = mul_div_ceil(notional, open_fee_bps as u64, BPS)?;
    let margin = margin_in
        .checked_sub(open_fee)
        .ok_or(error!(VaultError::MarginTooLow))?;
    let shares = mul_div_floor(notional, PRICE_SCALE, price)?;
    require!(shares > 0, VaultError::ZeroShares);
    let max_payout = mul_div_ceil(shares, PRICE_SCALE - price, PRICE_SCALE)?;
    Ok(OpenAmounts {
        notional,
        open_fee,
        margin,
        shares,
        max_payout,
    })
}

pub fn entry_margin_bps(
    base_bps: u16,
    steps: &[MarginStep],
    secs_to_close: i64,
    oi_start_bps: u16,
    oi_addon_bps: u16,
    reserved_after: u64,
    market_cap: u64,
) -> Result<u64> {
    let mut margin = base_bps as u64;
    for s in steps {
        if s.within_secs > 0 && secs_to_close < s.within_secs as i64 {
            margin = margin.max(s.margin_bps as u64);
        }
    }
    let used = if market_cap == 0 {
        BPS
    } else {
        mul_div_ceil(reserved_after, BPS, market_cap)?.min(BPS)
    };
    let start = (oi_start_bps as u64).min(BPS);
    let addon = if used <= start || oi_addon_bps == 0 {
        0
    } else {
        mul_div_ceil(oi_addon_bps as u64, used - start, BPS - start)?
    };
    Ok((margin + addon).min(BPS))
}

pub fn pnl(shares: u64, entry_price: u64, mark: u64) -> Result<i128> {
    let diff = mark as i128 - entry_price as i128;
    let num = (shares as i128)
        .checked_mul(diff)
        .ok_or(error!(VaultError::MathOverflow))?;
    Ok(num.div_euclid(PRICE_SCALE as i128))
}

pub fn holding_fee(notional: u64, bps_per_day: u16, from_ts: i64, to_ts: i64) -> Result<u64> {
    let elapsed = to_ts
        .saturating_sub(from_ts)
        .clamp(0, MAX_HOLDING_FEE_ELAPSED_SECS);
    if elapsed == 0 || bps_per_day == 0 {
        return Ok(0);
    }
    let num = (notional as u128)
        .checked_mul(bps_per_day as u128)
        .and_then(|v| v.checked_mul(elapsed as u128))
        .ok_or(error!(VaultError::MathOverflow))?;
    to_u64(num / (BPS as u128 * SECONDS_PER_DAY as u128))
}

pub fn utilization_bps(reserved: u64, lp_assets: u64) -> u64 {
    if lp_assets == 0 {
        return if reserved > 0 { BPS } else { 0 };
    }
    ((reserved as u128 * BPS as u128) / lp_assets as u128).min(BPS as u128) as u64
}

pub fn valid_borrow_curve(c: &BorrowCurve) -> bool {
    c.min_bps_per_day <= c.kink_bps_per_day
        && c.kink_bps_per_day <= c.max_bps_per_day
        && c.max_bps_per_day <= MAX_BORROW_BPS_PER_DAY
        && (c.kink_utilization_bps as u64) < BPS
}

pub fn borrow_rate_bps_per_day(c: &BorrowCurve, utilization_bps: u64) -> u64 {
    let u = utilization_bps.min(BPS);
    let (low, mid, high) = (c.min_bps_per_day as u64, c.kink_bps_per_day as u64, c.max_bps_per_day as u64);
    let kink = c.kink_utilization_bps as u64;
    if kink == 0 {
        return low + high.saturating_sub(low) * u / BPS;
    }
    if u <= kink {
        low + mid.saturating_sub(low) * u / kink
    } else {
        mid + high.saturating_sub(mid) * (u - kink) / (BPS - kink)
    }
}

pub fn borrow_index_after(index: u128, rate_bps_per_day: u64, elapsed_secs: i64) -> Result<u128> {
    if elapsed_secs <= 0 || rate_bps_per_day == 0 {
        return Ok(index);
    }
    let grown = (rate_bps_per_day as u128)
        .checked_mul(elapsed_secs as u128)
        .and_then(|v| v.checked_mul(BORROW_INDEX_SCALE))
        .ok_or(error!(VaultError::MathOverflow))?
        / (BPS as u128 * SECONDS_PER_DAY as u128);
    index.checked_add(grown).ok_or(error!(VaultError::MathOverflow))
}

pub fn borrow_fee(base: u64, index_now: u128, index_entry: u128) -> Result<u64> {
    let grown = index_now.saturating_sub(index_entry);
    if grown == 0 || base == 0 {
        return Ok(0);
    }
    let num = (base as u128).checked_mul(grown).ok_or(error!(VaultError::MathOverflow))?;
    to_u64(num / BORROW_INDEX_SCALE)
}

pub fn keeper_reward(amount: u64, cap_bps: u16, value_liquidated: u64, free_liquidity: u64) -> Result<u64> {
    let cap = mul_div_floor(value_liquidated, cap_bps as u64, BPS)?;
    Ok(amount.min(cap).min(free_liquidity))
}

pub fn position_value(shares: u64, mark: u64) -> Result<u64> {
    mul_div_floor(shares, mark, PRICE_SCALE)
}

pub fn equity(margin: u64, pnl: i128, holding_fee: u64) -> i128 {
    margin as i128 + pnl - holding_fee as i128
}

pub fn is_liquidatable(
    margin: u64,
    shares: u64,
    entry_price: u64,
    mark: u64,
    accrued_holding_fee: u64,
    maint_margin_bps: u16,
) -> Result<bool> {
    let eq = equity(margin, pnl(shares, entry_price, mark)?, accrued_holding_fee);
    let value = position_value(shares, mark)? as i128;
    let lhs = eq
        .checked_mul(BPS as i128)
        .ok_or(error!(VaultError::MathOverflow))?;
    let rhs = value
        .checked_mul(maint_margin_bps as i128)
        .ok_or(error!(VaultError::MathOverflow))?;
    Ok(lhs <= rhs)
}

pub fn bankruptcy_price(
    margin: u64,
    shares: u64,
    entry_price: u64,
    accrued_holding_fee: u64,
) -> Result<u64> {
    if shares == 0 {
        return Ok(0);
    }
    let net = margin as i128 - accrued_holding_fee as i128;
    let num = (entry_price as i128)
        .checked_mul(shares as i128)
        .and_then(|v| v.checked_sub(net.checked_mul(PRICE_SCALE as i128)?))
        .ok_or(error!(VaultError::MathOverflow))?;
    if num <= 0 {
        return Ok(0);
    }
    i128_to_u64((num + shares as i128 - 1) / shares as i128)
}

pub fn insurance_share(lp_fees: u64, fee_bps: u16, penalty: u64, penalty_bps: u16) -> Result<u64> {
    mul_div_floor(lp_fees, fee_bps as u64, BPS)?
        .checked_add(mul_div_floor(penalty, penalty_bps as u64, BPS)?)
        .ok_or(error!(VaultError::MathOverflow))
}

pub fn lp_fee_income(holding_fee: u64, profit_fee: u64, to_protocol: u64) -> Result<u64> {
    holding_fee
        .checked_add(profit_fee.saturating_sub(to_protocol))
        .ok_or(error!(VaultError::MathOverflow))
}

pub fn unpaid_loss(margin: u64, open_fee: u64, holding_fee_paid: u64, pnl: i128) -> Result<u64> {
    let covered = (margin as i128)
        .checked_add(open_fee as i128)
        .and_then(|v| v.checked_add(holding_fee_paid as i128))
        .and_then(|v| v.checked_add(pnl))
        .ok_or(error!(VaultError::MathOverflow))?;
    if covered >= 0 {
        Ok(0)
    } else {
        i128_to_u64(-covered)
    }
}

pub fn liq_floor_for(fixed: u32, entry_bps: u16, entry_price: u64) -> Result<u64> {
    Ok((fixed as u64).max(mul_div_ceil(entry_price, entry_bps as u64, BPS)?))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LiquidationRule {
    pub maint_bps: u16,
    pub floor: u64,
    pub partial: bool,
    pub target_bps: u16,
    pub penalty_bps: u16,
    pub min_remaining_bps: u16,
    pub min_partial_value: u64,
    pub profit_fee_bps: u16,
    pub protocol_share_bps: u16,
}

pub fn liquidation_due(
    margin: u64,
    shares: u64,
    entry_price: u64,
    mark: u64,
    accrued_holding_fee: u64,
    maint_margin_bps: u16,
    floor: u64,
) -> Result<bool> {
    if is_liquidatable(margin, shares, entry_price, mark, accrued_holding_fee, maint_margin_bps)? {
        return Ok(true);
    }
    if floor == 0 {
        return Ok(false);
    }
    let pb = bankruptcy_price(margin, shares, entry_price, accrued_holding_fee)?;
    if pb == 0 {
        return Ok(false);
    }
    let eq = equity(margin, pnl(shares, entry_price, mark)?, accrued_holding_fee);
    let lhs = eq
        .checked_mul(PRICE_SCALE as i128)
        .ok_or(error!(VaultError::MathOverflow))?;
    let rhs = (shares as i128)
        .checked_mul(floor.min(pb) as i128)
        .ok_or(error!(VaultError::MathOverflow))?;
    Ok(lhs <= rhs)
}

pub fn fully_paid(margin: u64, open_fee: u64, holding_fee_paid: u64, shares: u64, entry_price: u64) -> Result<bool> {
    let paid = margin as u128 + open_fee as u128 + holding_fee_paid as u128;
    Ok(paid >= mul_div_ceil(shares, entry_price, PRICE_SCALE)? as u128)
}

pub fn needs_closing(margin: u64, open_fee: u64, holding_fee_paid: u64, shares: u64, entry_price: u64) -> Result<bool> {
    Ok(!fully_paid(margin, open_fee, holding_fee_paid, shares, entry_price)?)
}

#[allow(clippy::too_many_arguments)]
pub fn position_liquidatable(
    margin: u64,
    open_fee: u64,
    holding_fee_paid: u64,
    shares: u64,
    entry_price: u64,
    mark: u64,
    accrued_holding_fee: u64,
    maint_margin_bps: u16,
    floor: u64,
) -> Result<bool> {
    if fully_paid(margin, open_fee, holding_fee_paid, shares, entry_price)? {
        return Ok(false);
    }
    liquidation_due(margin, shares, entry_price, mark, accrued_holding_fee, maint_margin_bps, floor)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LiquidationAmounts {
    pub full: bool,
    pub closed_shares: u64,
    pub shares: u64,
    pub margin: u64,
    pub equity: i128,
    pub bankruptcy_price: u64,
    pub close_price: u64,
    pub pnl: i128,
    pub penalty: u64,
    pub to_trader: u64,
    pub shortfall: u64,
    pub profit_fee: u64,
    pub to_protocol: u64,
    pub holding_fee: u64,
    pub lp_delta: i128,
    pub margin_delta: i128,
}

pub fn liquidation_amounts(
    margin: u64,
    shares: u64,
    entry_price: u64,
    mark: u64,
    accrued_holding_fee: u64,
    rule: &LiquidationRule,
) -> Result<LiquidationAmounts> {
    require!(mark <= PRICE_SCALE, VaultError::InvalidPrice);
    let eq = equity(margin, pnl(shares, entry_price, mark)?, accrued_holding_fee);
    let pb = bankruptcy_price(margin, shares, entry_price, accrued_holding_fee)?;
    if let Some(p) = partial_liquidation(margin, shares, entry_price, mark, accrued_holding_fee, rule, eq, pb)? {
        return Ok(p);
    }
    let c = close_amounts(
        margin,
        shares,
        entry_price,
        mark,
        accrued_holding_fee,
        rule.profit_fee_bps,
        rule.protocol_share_bps,
    )?;
    let penalty = mul_div_ceil(c.to_trader, rule.penalty_bps as u64, BPS)?.min(c.to_trader);
    let close_price = if c.to_trader > 0 && shares > 0 {
        mark.saturating_sub(mul_div_ceil(penalty, PRICE_SCALE, shares)?)
    } else {
        pb
    };
    Ok(LiquidationAmounts {
        full: true,
        closed_shares: shares,
        shares: 0,
        margin: 0,
        equity: eq,
        bankruptcy_price: pb,
        close_price,
        pnl: c.pnl,
        penalty,
        to_trader: c.to_trader - penalty,
        shortfall: if eq < 0 { i128_to_u64(-eq)? } else { 0 },
        profit_fee: c.profit_fee,
        to_protocol: c.to_protocol,
        holding_fee: c.holding_fee,
        lp_delta: c.lp_delta + penalty as i128,
        margin_delta: -(margin as i128),
    })
}

fn ceil_div_u128(a: u128, b: u128) -> u128 {
    a.div_ceil(b)
}

#[allow(clippy::too_many_arguments)]
fn partial_liquidation(
    margin: u64,
    shares: u64,
    entry_price: u64,
    mark: u64,
    fee: u64,
    rule: &LiquidationRule,
    eq: i128,
    pb: u64,
) -> Result<Option<LiquidationAmounts>> {
    let value = position_value(shares, mark)?;
    if !rule.partial || eq <= 0 || mark == 0 || shares < 2 || value < rule.min_partial_value || margin < fee {
        return Ok(None);
    }
    let ratio_line = mul_div_ceil(mark, rule.maint_bps as u64, BPS)?;
    let line = ratio_line.max(rule.floor.min(mark / 2));
    let per_share = mul_div_ceil(line, rule.target_bps as u64, rule.maint_bps as u64)?;
    let want = mul_div_ceil(shares, per_share, PRICE_SCALE)? as u128;
    let eq_u = eq as u128;
    let num = want.saturating_sub(eq_u) * BPS as u128;
    let den = (want * BPS as u128).saturating_sub(rule.penalty_bps as u128 * eq_u);
    if den == 0 {
        return Ok(None);
    }
    let closed = ceil_div_u128(shares as u128 * num, den).max(1);
    if closed >= shares as u128 {
        return Ok(None);
    }
    let closed = closed as u64;
    let kept = shares - closed;
    if (kept as u128) * (BPS as u128) < (shares as u128) * rule.min_remaining_bps as u128 {
        return Ok(None);
    }
    let realised = pnl(closed, entry_price, mark)?;
    let profit_fee = if realised > 0 {
        mul_div_ceil(i128_to_u64(realised)?, rule.profit_fee_bps as u64, BPS)?
    } else {
        0
    };
    let to_protocol = mul_div_floor(profit_fee, rule.protocol_share_bps as u64, BPS)?;
    let penalty = to_u64(ceil_div_u128(
        eq_u * closed as u128 * rule.penalty_bps as u128,
        shares as u128 * BPS as u128,
    ))?;
    let new_margin = (margin - fee) as i128 + realised - profit_fee as i128 - penalty as i128;
    if new_margin < 0 {
        return Ok(None);
    }
    let new_margin = i128_to_u64(new_margin)?;
    if liquidation_due(new_margin, kept, entry_price, mark, 0, rule.maint_bps, rule.floor)? {
        return Ok(None);
    }
    let margin_delta = new_margin as i128 - margin as i128;
    Ok(Some(LiquidationAmounts {
        full: false,
        closed_shares: closed,
        shares: kept,
        margin: new_margin,
        equity: eq,
        bankruptcy_price: pb,
        close_price: mark.saturating_sub(mul_div_ceil(penalty, PRICE_SCALE, closed)?),
        pnl: realised,
        penalty,
        to_trader: 0,
        shortfall: 0,
        profit_fee,
        to_protocol,
        holding_fee: fee,
        lp_delta: -margin_delta - to_protocol as i128,
        margin_delta,
    }))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CloseAmounts {
    pub pnl: i128,
    pub profit_fee: u64,
    pub to_protocol: u64,
    pub holding_fee: u64,
    pub to_trader: u64,
    pub lp_delta: i128,
}

pub fn close_amounts(
    margin: u64,
    shares: u64,
    entry_price: u64,
    exit_price: u64,
    accrued_holding_fee: u64,
    profit_fee_bps: u16,
    protocol_share_bps: u16,
) -> Result<CloseAmounts> {
    let pnl = pnl(shares, entry_price, exit_price)?;
    if pnl > 0 {
        let gain = i128_to_u64(pnl)?;
        let profit_fee = mul_div_ceil(gain, profit_fee_bps as u64, BPS)?;
        let to_protocol = mul_div_floor(profit_fee, protocol_share_bps as u64, BPS)?;
        let net_gain = gain
            .checked_sub(profit_fee)
            .ok_or(error!(VaultError::MathOverflow))?;
        let gross = margin
            .checked_add(net_gain)
            .ok_or(error!(VaultError::MathOverflow))?;
        let holding_fee = accrued_holding_fee.min(gross);
        let to_trader = gross - holding_fee;
        let lp_delta = holding_fee as i128 - net_gain as i128 - to_protocol as i128;
        Ok(CloseAmounts {
            pnl,
            profit_fee,
            to_protocol,
            holding_fee,
            to_trader,
            lp_delta,
        })
    } else {
        let after_loss = (margin as i128 + pnl).max(0);
        let holding_fee = (accrued_holding_fee as i128).min(after_loss);
        let to_trader = after_loss - holding_fee;
        let lp_delta = margin as i128 - to_trader;
        Ok(CloseAmounts {
            pnl,
            profit_fee: 0,
            to_protocol: 0,
            holding_fee: i128_to_u64(holding_fee)?,
            to_trader: i128_to_u64(to_trader)?,
            lp_delta,
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DeleverageAmounts {
    pub shares: u64,
    pub margin: u64,
    pub closed_shares: u64,
    pub pnl: i128,
    pub profit_fee: u64,
    pub to_protocol: u64,
    pub holding_fee: u64,
    pub lp_delta: i128,
    pub margin_delta: i128,
}

pub fn deleverage_amounts(
    margin: u64,
    shares: u64,
    entry_price: u64,
    mark: u64,
    accrued_holding_fee: u64,
    profit_fee_bps: u16,
    protocol_share_bps: u16,
) -> Result<DeleverageAmounts> {
    require!(mark <= PRICE_SCALE, VaultError::InvalidPrice);
    let cost = mul_div_ceil(shares, entry_price, PRICE_SCALE)?;
    require!(
        (margin as i128) - (accrued_holding_fee as i128) < cost as i128,
        VaultError::AlreadyDeleveraged
    );
    let eq = equity(margin, pnl(shares, entry_price, mark)?, accrued_holding_fee);
    require!(eq > 0 && mark > 0, VaultError::PositionInsolvent);

    let keep_for = |fee: u64| -> Result<u64> {
        let budget = (eq - fee as i128 - 2).max(0) as u64;
        Ok(mul_div_floor(budget, PRICE_SCALE, mark)?.min(shares))
    };
    let fee_on = |keep: u64| -> Result<u64> {
        let realised = pnl(shares - keep, entry_price, mark)?;
        if realised > 0 {
            mul_div_ceil(realised as u64, profit_fee_bps as u64, BPS)
        } else {
            Ok(0)
        }
    };
    let gain_all = pnl(shares, entry_price, mark)?.max(0) as u64;
    let fee_max = mul_div_ceil(gain_all, profit_fee_bps as u64, BPS)?;
    let keep1 = keep_for(fee_max)?;
    let mut keep = keep_for(fee_on(keep1)?)?.max(keep1);
    for _ in 0..64 {
        let closed = shares - keep;
        let realised = pnl(closed, entry_price, mark)?;
        let profit_fee = if realised > 0 {
            mul_div_ceil(realised as u64, profit_fee_bps as u64, BPS)?
        } else {
            0
        };
        let available = margin as i128 + realised - profit_fee as i128;
        let holding_fee = (accrued_holding_fee as i128).min(available.max(0));
        let new_margin = available - holding_fee;
        let need = mul_div_ceil(keep, entry_price, PRICE_SCALE)? as i128;
        if new_margin >= need || keep == 0 {
            let to_protocol = mul_div_floor(profit_fee, protocol_share_bps as u64, BPS)?;
            let holding_fee = i128_to_u64(holding_fee)?;
            let margin_delta = new_margin - margin as i128;
            return Ok(DeleverageAmounts {
                shares: keep,
                margin: i128_to_u64(new_margin.max(0))?,
                closed_shares: closed,
                pnl: realised,
                profit_fee,
                to_protocol,
                holding_fee,
                lp_delta: -margin_delta - to_protocol as i128,
                margin_delta,
            });
        }
        keep -= 1;
    }
    err!(VaultError::MathOverflow)
}

pub fn lp_shares_for_deposit(amount: u64, lp_assets: u64, lp_supply: u64) -> Result<u64> {
    let supply = lp_supply
        .checked_add(VIRTUAL_LP_SHARES)
        .ok_or(error!(VaultError::MathOverflow))?;
    let assets = lp_assets
        .checked_add(VIRTUAL_LP_ASSETS)
        .ok_or(error!(VaultError::MathOverflow))?;
    mul_div_floor(amount, supply, assets)
}

pub fn reduce_slice(margin: u64, shares: u64, entry_price: u64, notional: u64, close_shares: u64) -> Result<(u64, u64)> {
    require!(close_shares > 0 && close_shares < shares, VaultError::InvalidAmount);
    let slice_margin = mul_div_floor(margin, close_shares, shares)?;
    let remaining_notional = mul_div_floor(shares - close_shares, entry_price, PRICE_SCALE)?;
    let slice_notional = notional
        .checked_sub(remaining_notional)
        .ok_or(error!(VaultError::MathOverflow))?;
    Ok((slice_margin, slice_notional))
}

pub fn lp_price_band(lp_assets: u64, reserved: u64, total_margin: u64, lp_supply: u64) -> Result<(u64, u64)> {
    let supply = lp_supply
        .checked_add(VIRTUAL_LP_SHARES)
        .ok_or(error!(VaultError::MathOverflow))?;
    let low = lp_assets
        .saturating_sub(reserved)
        .checked_add(VIRTUAL_LP_ASSETS)
        .ok_or(error!(VaultError::MathOverflow))?;
    let high = lp_assets
        .checked_add(total_margin)
        .and_then(|v| v.checked_add(VIRTUAL_LP_ASSETS))
        .ok_or(error!(VaultError::MathOverflow))?;
    Ok((mul_div_floor(low, LP_PRICE_SCALE, supply)?, mul_div_ceil(high, LP_PRICE_SCALE, supply)?))
}

pub fn lp_shares_at_price(amount: u64, share_price: u64) -> Result<u64> {
    require!(share_price > 0, VaultError::InvalidPrice);
    mul_div_floor(amount, LP_PRICE_SCALE, share_price)
}

pub fn lp_usdc_at_price(shares: u64, share_price: u64) -> Result<u64> {
    mul_div_floor(shares, share_price, LP_PRICE_SCALE)
}

pub fn lp_assets_for_shares(shares: u64, lp_assets: u64, lp_supply: u64) -> Result<u64> {
    let supply = lp_supply
        .checked_add(VIRTUAL_LP_SHARES)
        .ok_or(error!(VaultError::MathOverflow))?;
    let assets = lp_assets
        .checked_add(VIRTUAL_LP_ASSETS)
        .ok_or(error!(VaultError::MathOverflow))?;
    mul_div_floor(shares, assets, supply)
}

#[cfg(test)]
mod borrow_tests {
    use super::*;

    const CURVE: BorrowCurve = BorrowCurve { start_ts: 1, min_bps_per_day: 5, kink_utilization_bps: 6_000, kink_bps_per_day: 25, max_bps_per_day: 400 };

    #[test]
    fn utilization_is_reserved_over_assets_capped_at_one() {
        assert_eq!(utilization_bps(0, 0), 0);
        assert_eq!(utilization_bps(1, 0), BPS);
        assert_eq!(utilization_bps(250, 1_000), 2_500);
        assert_eq!(utilization_bps(2_000, 1_000), BPS);
    }

    #[test]
    fn the_rate_rises_with_utilization_and_steepens_past_the_kink() {
        assert_eq!(borrow_rate_bps_per_day(&CURVE, 0), 5);
        assert_eq!(borrow_rate_bps_per_day(&CURVE, 3_000), 15);
        assert_eq!(borrow_rate_bps_per_day(&CURVE, 6_000), 25);
        assert_eq!(borrow_rate_bps_per_day(&CURVE, 8_000), 25 + 375 * 2_000 / 4_000);
        assert_eq!(borrow_rate_bps_per_day(&CURVE, 10_000), 400);
        assert_eq!(borrow_rate_bps_per_day(&CURVE, 20_000), 400);
        let mut last = 0;
        for u in (0..=10_000).step_by(250) {
            let r = borrow_rate_bps_per_day(&CURVE, u);
            assert!(r >= last, "rate falls at {u}");
            last = r;
        }
        let below = borrow_rate_bps_per_day(&CURVE, 6_000) - borrow_rate_bps_per_day(&CURVE, 5_000);
        let above = borrow_rate_bps_per_day(&CURVE, 7_000) - borrow_rate_bps_per_day(&CURVE, 6_000);
        assert!(above > 10 * below);
        let linear = BorrowCurve { kink_utilization_bps: 0, ..CURVE };
        assert_eq!(borrow_rate_bps_per_day(&linear, 5_000), 5 + 395 / 2);
    }

    #[test]
    fn the_index_charges_each_interval_at_its_own_rate() {
        let day = SECONDS_PER_DAY;
        let a = borrow_index_after(0, 25, day).unwrap();
        assert_eq!(a, 25 * BORROW_INDEX_SCALE / BPS as u128);
        let b = borrow_index_after(a, 400, day / 2).unwrap();
        assert_eq!(borrow_fee(1_000_000_000, b, 0).unwrap(), 2_500_000 + 20_000_000);
        assert_eq!(borrow_fee(1_000_000_000, b, a).unwrap(), 20_000_000);
        assert_eq!(borrow_index_after(a, 0, day).unwrap(), a);
        assert_eq!(borrow_index_after(a, 25, 0).unwrap(), a);
        assert_eq!(borrow_fee(1_000_000_000, a, b).unwrap(), 0);
    }

    #[test]
    fn golden_values_shared_with_the_sdk() {
        let u = utilization_bps(5_378_123_456, 10_003_600_000);
        assert_eq!(u, 5_376);
        let r = borrow_rate_bps_per_day(&CURVE, u);
        assert_eq!(r, 22);
        let idx = borrow_index_after(0, r, 2 * SECONDS_PER_DAY + 1_234).unwrap();
        assert_eq!(idx, 4_431_421_296);
        assert_eq!(borrow_fee(5_378_123_456, idx, 0).unwrap(), 23_832_730);
        assert_eq!(holding_fee(3_585_000_000, 5, 0, 3 * SECONDS_PER_DAY).unwrap(), 5_377_500);
        assert_eq!(borrow_rate_bps_per_day(&CURVE, utilization_bps(6_706_000_000, 10_007_000_000)), 90);
    }

    #[test]
    fn curve_validation() {
        assert!(valid_borrow_curve(&CURVE));
        assert!(valid_borrow_curve(&BorrowCurve::default()));
        assert!(!valid_borrow_curve(&BorrowCurve { kink_bps_per_day: 4, ..CURVE }));
        assert!(!valid_borrow_curve(&BorrowCurve { max_bps_per_day: 20, ..CURVE }));
        assert!(!valid_borrow_curve(&BorrowCurve { max_bps_per_day: 10_001, ..CURVE }));
        assert!(!valid_borrow_curve(&BorrowCurve { kink_utilization_bps: 10_000, ..CURVE }));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const USD: u64 = 1_000_000;
    const SHARE: u64 = 1_000_000;

    fn usd(x: f64) -> u64 {
        (x * USD as f64).round() as u64
    }

    fn dl(margin: u64, shares: u64, entry: u64, mark: u64) -> DeleverageAmounts {
        deleverage_amounts(margin, shares, entry, mark, 0, 1_000, 3_000).unwrap()
    }

    #[test]
    fn deleverage_in_profit_leaves_a_1x_position_and_keeps_the_equity() {
        let (m, s, e, x) = (usd(99.80), 400 * SHARE, 500_000, 600_000);
        let d = dl(m, s, e, x);
        assert!(d.margin as u128 * PRICE_SCALE as u128 >= d.shares as u128 * e as u128);
        let before = equity(m, pnl(s, e, x).unwrap(), 0);
        let after = equity(d.margin, pnl(d.shares, e, x).unwrap(), 0);
        assert!(before - after >= d.profit_fee as i128 && before - after <= d.profit_fee as i128 + 4);
        assert!(d.pnl > 0 && d.profit_fee > 0);
        assert_eq!(d.lp_delta + d.margin_delta + d.to_protocol as i128, 0);
        assert!(d.margin as i128 + pnl(d.shares, e, 0).unwrap() >= 0);
        let excess = d.margin as i128 - mul_div_ceil(d.shares, e, PRICE_SCALE).unwrap() as i128;
        assert!(excess >= 0 && excess * 1_000 <= before, "excess {excess} of equity {before}");
    }

    #[test]
    fn deleverage_in_loss_realises_the_loss_into_the_pool() {
        let (m, s, e, x) = (usd(99.80), 400 * SHARE, 500_000, 400_000);
        let d = dl(m, s, e, x);
        assert!(d.pnl < 0 && d.profit_fee == 0);
        assert!(d.margin as u128 * PRICE_SCALE as u128 >= d.shares as u128 * e as u128);
        assert!(d.lp_delta > 0, "the realised loss goes to LPs");
        assert_eq!(d.lp_delta + d.margin_delta, 0);
    }

    #[test]
    fn deleverage_refuses_1x_and_insolvent_positions() {
        let o = open_amounts(100 * USD, 10_000, 500_000, 0).unwrap();
        assert!(deleverage_amounts(o.margin, o.shares, 500_000, 400_000, 0, 1_000, 3_000).is_err());
        assert!(deleverage_amounts(usd(99.80), 400 * SHARE, 500_000, 240_000, 0, 1_000, 3_000).is_err());
    }

    #[test]
    fn deleverage_takes_a_fee_above_the_margin_from_the_realised_gain() {
        let (m, s, e, x, fee) = (usd(20.0), 400 * SHARE, 500_000, 600_000, usd(30.0));
        let d = deleverage_amounts(m, s, e, x, fee, 1_000, 3_000).unwrap();
        assert_eq!(d.holding_fee, fee, "the whole fee is collected, none written off");
        assert_eq!((d.shares, d.margin, d.pnl, d.profit_fee), (44_055_551, 22_034_999, 35_594_444, 3_559_445));
        assert!(d.margin as u128 * PRICE_SCALE as u128 >= d.shares as u128 * e as u128);
        assert_eq!(d.lp_delta + d.margin_delta + d.to_protocol as i128, 0);
        let before = equity(m, pnl(s, e, x).unwrap(), fee);
        let after = equity(d.margin, pnl(d.shares, e, x).unwrap(), 0);
        assert!(before - after >= d.profit_fee as i128 && before - after <= d.profit_fee as i128 + 4);
    }

    #[test]
    fn deleverage_keeps_the_kept_shares_paid_at_the_highest_profit_fee() {
        for entry in [100_000u64, 500_000, 900_000] {
            for lev in [15_000u32, 40_000] {
                let o = open_amounts(100 * USD, lev, entry, 10).unwrap();
                for fee in [0u64, o.margin / 2, o.margin + 5 * USD] {
                    for mark in (50_000u64..=950_000).step_by(100_000) {
                        if let Ok(d) = deleverage_amounts(o.margin, o.shares, entry, mark, fee, MAX_PROFIT_FEE_BPS, 3_000) {
                            assert!(d.margin as u128 * PRICE_SCALE as u128 >= d.shares as u128 * entry as u128);
                            assert_eq!(d.lp_delta + d.margin_delta + d.to_protocol as i128, 0);
                            let available = o.margin as i128 + d.pnl - d.profit_fee as i128;
                            assert_eq!(d.holding_fee as i128, (fee as i128).min(available.max(0)));
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn time_fees_round_down_by_less_than_one_micro_usdc() {
        let day = BPS as u128 * SECONDS_PER_DAY as u128;
        for (notional, bps, secs) in [(usd(123.456789), 5u16, 3_601i64), (usd(1.0), 7, 1), (usd(99_999.0), 100, 86_399)] {
            let fee = holding_fee(notional, bps, 0, secs).unwrap() as u128;
            let exact = notional as u128 * bps as u128 * secs as u128;
            assert!(fee * day <= exact && exact - fee * day < day, "{notional} at {bps} bps for {secs}s");
        }
        for (base, grown) in [(usd(10.0), 7u128), (usd(123.456789), BORROW_INDEX_SCALE / 3), (1, BORROW_INDEX_SCALE - 1)] {
            let fee = borrow_fee(base, grown, 0).unwrap() as u128;
            let exact = base as u128 * grown;
            assert!(fee * BORROW_INDEX_SCALE <= exact && exact - fee * BORROW_INDEX_SCALE < BORROW_INDEX_SCALE);
        }
    }

    #[test]
    fn deleverage_charges_the_holding_fee() {
        let d = deleverage_amounts(usd(99.80), 400 * SHARE, 500_000, 500_000, usd(1.0), 1_000, 3_000).unwrap();
        assert_eq!(d.holding_fee, usd(1.0));
        assert!(d.margin as u128 * PRICE_SCALE as u128 >= d.shares as u128 * 500_000u128);
    }

    #[test]
    fn deleverage_sweep_always_fully_collateralises() {
        for entry in [100_000u64, 250_000, 500_000, 750_000, 900_000] {
            for lev in [12_500u32, 15_000, 20_000, 30_000, 40_000] {
                let o = open_amounts(100 * USD, lev, entry, 10).unwrap();
                for mark in (50_000u64..=950_000).step_by(50_000) {
                    match deleverage_amounts(o.margin, o.shares, entry, mark, 1_234, 1_000, 3_000) {
                        Ok(d) => {
                            assert!(d.shares < o.shares);
                            assert!(d.margin as u128 * PRICE_SCALE as u128 >= d.shares as u128 * entry as u128);
                            assert_eq!(d.lp_delta + d.margin_delta + d.to_protocol as i128, 0);
                            let max_kept = (equity(o.margin, pnl(o.shares, entry, mark).unwrap(), 1_234)) as u128
                                * PRICE_SCALE as u128 / mark as u128;
                            assert!(d.shares as u128 <= max_kept);
                        }
                        Err(_) => {
                            assert!(equity(o.margin, pnl(o.shares, entry, mark).unwrap(), 1_234) <= 0);
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn deleverage_golden_values_match_the_typescript_mirror() {
        let cases: [((u64, u64, u64, u64, u64), (u64, u64, i128, u64, u64, i128, i128)); 3] = [
            ((99800000, 400000000, 500000, 600000, 0), (230105551, 115090499, 16989444, 1698945, 509683, -15800182, 15290499)),
            ((99800000, 400000000, 500000, 400000, 0), (149499995, 74749999, -25050001, 0, 0, 25050001, -25050001)),
            ((99600000, 1000000000, 400000, 380000, 1234), (209470431, 83788174, -15810592, 0, 0, 15811826, -15811826)),
        ];
        for ((m, s, e, x, hf), want) in cases {
            let d = deleverage_amounts(m, s, e, x, hf, 1_000, 3_000).unwrap();
            assert_eq!((d.shares, d.margin, d.pnl, d.profit_fee, d.to_protocol, d.lp_delta, d.margin_delta), want);
        }
    }

    #[test]
    fn worked_example_open() {
        let o = open_amounts(200 * USD, 20_000, 400_000, 10).unwrap();
        assert_eq!(o.notional, 400 * USD);
        assert_eq!(o.shares, 1_000 * SHARE);
        assert_eq!(o.open_fee, usd(0.40));
        assert_eq!(o.margin, usd(199.60));
        assert_eq!(o.max_payout, 600 * USD);
    }

    #[test]
    fn worked_example_close_in_profit() {
        let c = close_amounts(usd(199.60), 1_000 * SHARE, 400_000, 600_000, 0, 1_000, 3_000)
            .unwrap();
        assert_eq!(c.pnl, 200 * USD as i128);
        assert_eq!(c.profit_fee, 20 * USD);
        assert_eq!(c.to_protocol, 6 * USD);
        assert_eq!(c.to_trader, usd(379.60));
        assert_eq!(c.lp_delta, -(186 * USD as i128));
    }

    #[test]
    fn worked_example_close_in_loss() {
        let c = close_amounts(usd(199.60), 1_000 * SHARE, 400_000, 350_000, 0, 1_000, 3_000)
            .unwrap();
        assert_eq!(c.pnl, -(50 * USD as i128));
        assert_eq!(c.profit_fee, 0);
        assert_eq!(c.to_trader, usd(149.60));
        assert_eq!(c.lp_delta, 50 * USD as i128);
    }

    #[test]
    fn worked_example_resolves_yes() {
        let c = close_amounts(usd(199.60), 1_000 * SHARE, 400_000, PRICE_SCALE, 0, 1_000, 3_000)
            .unwrap();
        assert_eq!(c.pnl, 600 * USD as i128);
        assert_eq!(c.profit_fee, 60 * USD);
        assert_eq!(c.to_trader, usd(739.60));
        assert!(-c.lp_delta <= 600 * USD as i128);
    }

    #[test]
    fn worked_example_resolves_no() {
        let c = close_amounts(usd(199.60), 1_000 * SHARE, 400_000, 0, 0, 1_000, 3_000).unwrap();
        assert_eq!(c.to_trader, 0);
        assert_eq!(c.lp_delta, usd(199.60) as i128);
    }

    #[test]
    fn liquidation_boundary_matches_doc_formula() {
        let o = open_amounts(100 * USD, 40_000, 400_000, 10).unwrap();
        assert_eq!(o.shares, 1_000 * SHARE);
        assert_eq!(o.margin, usd(99.60));
        assert!(is_liquidatable(o.margin, o.shares, 400_000, 375_500, 0, 2_000).unwrap());
        assert!(!is_liquidatable(o.margin, o.shares, 400_000, 375_501, 0, 2_000).unwrap());
        assert!(is_liquidatable(100 * USD, o.shares, 400_000, 375_000, 0, 2_000).unwrap());
        assert!(!is_liquidatable(100 * USD, o.shares, 400_000, 375_001, 0, 2_000).unwrap());
        assert!(!is_liquidatable(o.margin, o.shares, 400_000, 400_000, 0, 2_000).unwrap());
        assert!(is_liquidatable(o.margin, o.shares, 400_000, 0, 0, 2_000).unwrap());
    }

    #[test]
    fn holding_fee_accrues_per_second() {
        let notional = 400 * USD;
        assert_eq!(holding_fee(notional, 5, 0, 86_400).unwrap(), usd(0.20));
        assert_eq!(holding_fee(notional, 5, 0, 43_200).unwrap(), usd(0.10));
        assert_eq!(holding_fee(notional, 5, 100, 100).unwrap(), 0);
        assert_eq!(holding_fee(notional, 5, 100, 50).unwrap(), 0);
        assert_eq!(holding_fee(notional, 0, 0, 86_400).unwrap(), 0);
        assert!(holding_fee(1_000_000_000 * USD, 100, 0, i64::MAX).is_ok());
        assert!(holding_fee(u64::MAX, 100, 0, i64::MAX).is_err());
    }

    #[test]
    fn holding_fee_reduces_proceeds() {
        let c = close_amounts(usd(199.60), 1_000 * SHARE, 400_000, 600_000, usd(0.20), 1_000, 3_000)
            .unwrap();
        assert_eq!(c.holding_fee, usd(0.20));
        assert_eq!(c.to_trader, usd(379.40));
        assert_eq!(c.lp_delta, -(186 * USD as i128) + usd(0.20) as i128);

        let c = close_amounts(usd(199.60), 1_000 * SHARE, 400_000, 350_000, usd(0.20), 1_000, 3_000)
            .unwrap();
        assert_eq!(c.to_trader, usd(149.40));
        assert_eq!(c.lp_delta, usd(50.20) as i128);
    }

    #[test]
    fn loss_never_exceeds_margin() {
        let c = close_amounts(10 * USD, 1_000 * SHARE, 400_000, 100_000, usd(5.0), 1_000, 3_000)
            .unwrap();
        assert_eq!(c.to_trader, 0);
        assert_eq!(c.holding_fee, 0);
        assert_eq!(c.lp_delta, 10 * USD as i128);
    }

    #[test]
    fn huge_holding_fee_is_capped() {
        let c = close_amounts(10 * USD, 1_000 * SHARE, 400_000, 410_000, 1_000 * USD, 1_000, 3_000)
            .unwrap();
        assert_eq!(c.to_trader, 0);
        assert_eq!(c.holding_fee, 19 * USD);
    }

    #[test]
    fn vault_balance_is_conserved_on_close() {
        for &(margin, entry, exit, fee) in &[
            (usd(199.60), 400_000u64, 600_000u64, 0u64),
            (usd(199.60), 400_000, 350_000, usd(1.0)),
            (usd(3.33), 123_457, 999_999, 7),
            (usd(3.33), 987_654, 1, 0),
            (usd(50.0), 500_000, 500_000, usd(0.5)),
            (1, 999_999, 1_000_000, 0),
        ] {
            let shares = mul_div_floor(margin * 3, PRICE_SCALE, entry).unwrap();
            let c = close_amounts(margin, shares, entry, exit, fee, 1_000, 3_000).unwrap();
            assert_eq!(
                -(margin as i128) + c.lp_delta + c.to_protocol as i128,
                -(c.to_trader as i128),
                "margin={margin} entry={entry} exit={exit} fee={fee}"
            );
        }
    }

    #[test]
    fn rounding_favours_the_pool() {
        assert_eq!(pnl(1, 400_000, 399_999).unwrap(), -1);
        assert_eq!(pnl(1, 399_999, 400_000).unwrap(), 0);
        let o = open_amounts(USD, 30_000, 333_333, 10).unwrap();
        assert_eq!(o.notional, 3 * USD);
        assert_eq!(o.shares, 9_000_009);
        assert_eq!(o.open_fee, 3_000);
        assert_eq!(o.max_payout, mul_div_ceil(9_000_009, 666_667, PRICE_SCALE).unwrap());
        assert!(o.max_payout as u128 * PRICE_SCALE as u128 >= o.shares as u128 * 666_667);
    }

    #[test]
    fn open_rejects_bad_prices() {
        assert!(open_amounts(USD, 20_000, 0, 10).is_err());
        assert!(open_amounts(USD, 20_000, PRICE_SCALE, 10).is_err());
        assert!(open_amounts(USD, 20_000, PRICE_SCALE + 1, 10).is_err());
        assert!(open_amounts(USD, 20_000, 1, 10).is_ok());
    }

    #[test]
    fn price_freshness() {
        assert!(check_price(400_000, 1_000, 1_030, 30).is_ok());
        assert!(check_price(400_000, 1_000, 1_031, 30).is_err());
        assert!(check_price(400_000, 1_060, 1_000, 30).is_ok());
        assert!(check_price(400_000, 1_061, 1_000, 30).is_err());
        assert!(check_price(PRICE_SCALE, 1_000, 1_000, 30).is_ok());
        assert!(check_price(PRICE_SCALE + 1, 1_000, 1_000, 30).is_err());
    }

    #[test]
    fn reduce_slice_golden_values() {
        assert_eq!(reduce_slice(99_600_000, 1_000_000_000, 400_000, 400_000_000, 250_000_000).unwrap(), (24_900_000, 100_000_000));
        assert_eq!(reduce_slice(99_599_999, 999_999_999, 412_345, 412_344_999, 333_333_333).unwrap(), (33_199_999, 137_448_333));
        assert!(reduce_slice(1, 10, 1, 1, 10).is_err());
        assert!(reduce_slice(1, 10, 1, 1, 0).is_err());
    }

    #[test]
    fn lp_price_band_golden_values() {
        let (low, high) = lp_price_band(100_000 * 1_000_000, 20_000 * 1_000_000, 5_000 * 1_000_000, 95_000 * 1_000_000).unwrap();
        assert_eq!((low, high), (842_106_925_190, 1_105_262_049_874));
        assert_eq!(lp_shares_at_price(1_000 * 1_000_000, low).unwrap(), 1_187_497_656);
        assert_eq!(lp_usdc_at_price(1_000 * 1_000_000, high).unwrap(), 1_105_262_049);
        assert_eq!(lp_price_band(1_000, 2_000, 0, 95_000 * 1_000_000).unwrap().0, 10_526_204);
        assert!(lp_shares_at_price(1, 0).is_err());
    }

    #[test]
    fn lp_share_math() {
        assert_eq!(lp_shares_for_deposit(1_000 * USD, 0, 0).unwrap(), 1_000 * USD);
        let s = lp_shares_for_deposit(1_000 * USD, 2_000 * USD, 1_000 * USD).unwrap();
        assert!(s < 501 * USD && s > 499 * USD);
        let assets = lp_assets_for_shares(s, 3_000 * USD, 1_000 * USD + s).unwrap();
        assert!(assets <= 1_000 * USD);
        assert!(lp_shares_for_deposit(100 * USD, 1_000_000 * USD, 1).unwrap() > 0);
    }

    #[test]
    fn apply_delta_checks() {
        assert_eq!(apply_delta(10, -3).unwrap(), 7);
        assert_eq!(apply_delta(10, 5).unwrap(), 15);
        assert!(apply_delta(10, -11).is_err());
        assert!(apply_delta(u64::MAX, 1).is_err());
    }


    const M4: u64 = 99_600_000;
    const S4: u64 = 1_000_000_000;
    const E4: u64 = 400_000;

    fn liq_rule(partial: bool, penalty_bps: u16, floor: u64) -> LiquidationRule {
        LiquidationRule {
            maint_bps: 2_000,
            floor,
            partial,
            target_bps: 3_000,
            penalty_bps,
            min_remaining_bps: 1_000,
            min_partial_value: 10_000_000,
            profit_fee_bps: 1_000,
            protocol_share_bps: 3_000,
        }
    }

    fn balanced(l: &LiquidationAmounts) -> bool {
        l.lp_delta + l.margin_delta + l.to_protocol as i128 == -(l.to_trader as i128)
    }

    #[test]
    fn bankruptcy_price_is_where_equity_is_zero() {
        assert_eq!(bankruptcy_price(M4, S4, E4, 0).unwrap(), 300_400);
        assert_eq!(equity(M4, pnl(S4, E4, 300_400).unwrap(), 0), 0);
        assert_eq!(bankruptcy_price(M4, S4, E4, 400_000).unwrap(), 300_800);
        assert_eq!(bankruptcy_price(400_000_000, S4, E4, 0).unwrap(), 0);
        assert_eq!(bankruptcy_price(M4, 0, E4, 0).unwrap(), 0);
    }

    #[test]
    fn the_floor_liquidates_low_leverage_positions_near_bankruptcy() {
        let (m, s, e) = (99_850_000, 500_000_000, 300_000);
        assert_eq!(bankruptcy_price(m, s, e, 0).unwrap(), 100_300);
        assert!(liquidation_due(m, s, e, 150_300, 0, 2_000, 50_000).unwrap());
        assert!(!liquidation_due(m, s, e, 150_301, 0, 2_000, 50_000).unwrap());
        assert!(!liquidation_due(m, s, e, 150_300, 0, 2_000, 0).unwrap(), "floor off: ratio only");
        let l = liquidation_amounts(m, s, e, 150_300, 0, &liq_rule(true, 5_000, 50_000)).unwrap();
        assert_eq!((l.full, l.closed_shares), (false, 250_000_000));
        assert!(!liquidation_due(l.margin, l.shares, e, 125_301, 0, 2_000, 50_000).unwrap());
        assert!(liquidation_due(l.margin, l.shares, e, 125_300, 0, 2_000, 50_000).unwrap());
        let o = open_amounts(100_000_000, 10_000, 300_000, 10).unwrap();
        assert!(!liquidation_due(o.margin, o.shares, 300_000, 2_000, 0, 2_000, 50_000).unwrap());
    }

    #[test]
    fn full_liquidation_returns_what_is_left_after_the_penalty() {
        let l = liquidation_amounts(M4, S4, E4, 375_500, 0, &liq_rule(false, 5_000, 50_000)).unwrap();
        assert!(l.full);
        assert_eq!((l.equity, l.penalty, l.to_trader, l.shortfall), (75_100_000, 37_550_000, 37_550_000, 0));
        assert_eq!((l.lp_delta, l.margin_delta), (62_050_000, -99_600_000));
        assert_eq!((l.bankruptcy_price, l.close_price), (300_400, 337_950));
        assert!(balanced(&l));
    }

    #[test]
    fn partial_liquidation_restores_the_target_ratio() {
        let l = liquidation_amounts(M4, S4, E4, 375_500, 0, &liq_rule(true, 5_000, 50_000)).unwrap();
        assert!(!l.full);
        assert_eq!((l.closed_shares, l.shares), (500_000_000, 500_000_000));
        assert_eq!((l.pnl, l.penalty, l.margin, l.to_trader), (-12_250_000, 18_775_000, 68_575_000, 0));
        let eq_after = equity(l.margin, pnl(l.shares, E4, 375_500).unwrap(), 0);
        assert_eq!(eq_after, 56_325_000);
        assert!(!liquidation_due(l.margin, l.shares, E4, 375_500, 0, 2_000, 50_000).unwrap());
        assert_eq!(l.close_price, 337_950);
        assert!(balanced(&l));
    }

    #[test]
    fn little_left_or_a_small_position_means_a_full_liquidation() {
        let l = liquidation_amounts(M4, S4, E4, 310_000, 0, &liq_rule(true, 5_000, 50_000)).unwrap();
        assert!(l.full);
        assert_eq!((l.penalty, l.to_trader), (4_800_000, 4_800_000));
        let o = open_amounts(2_000_000, 40_000, E4, 10).unwrap();
        let l = liquidation_amounts(o.margin, o.shares, E4, 375_500, 0, &liq_rule(true, 5_000, 50_000)).unwrap();
        assert!(l.full && l.to_trader > 0);
        assert!(balanced(&l));
    }

    #[test]
    fn a_gap_through_bankruptcy_returns_nothing_and_records_the_shortfall() {
        let l = liquidation_amounts(M4, S4, E4, 100_000, 0, &liq_rule(true, 5_000, 50_000)).unwrap();
        assert!(l.full);
        assert_eq!((l.to_trader, l.penalty, l.shortfall), (0, 0, 200_400_000));
        assert_eq!(l.lp_delta, M4 as i128, "the pool takes the whole margin");
        assert_eq!(l.close_price, 300_400, "the margin covered the loss down to bankruptcy");
        assert!(balanced(&l));
    }

    #[test]
    fn a_full_penalty_without_partials_is_the_hackathon_rule() {
        let l = liquidation_amounts(M4, S4, E4, 375_500, 0, &liq_rule(false, 10_000, 0)).unwrap();
        assert!(l.full);
        assert_eq!((l.to_trader, l.lp_delta), (0, M4 as i128), "all margin to the pool, as before");
        let l = liquidation_amounts(M4, S4, E4, 375_500, 0, &liq_rule(true, 10_000, 0)).unwrap();
        assert!(l.full);
    }

    #[test]
    fn liquidation_charges_the_holding_fee_owed() {
        let l = liquidation_amounts(M4, S4, E4, 376_000, 400_000, &liq_rule(true, 5_000, 50_000)).unwrap();
        assert!(!l.full);
        assert_eq!(l.holding_fee, 400_000);
        assert!(balanced(&l));
    }

    #[test]
    fn liquidation_sweep_balances_and_leaves_the_rest_healthy() {
        let rule = liq_rule(true, 5_000, 50_000);
        for lev in [11_000u32, 15_000, 20_000, 30_000, 40_000] {
            for entry in [100_000u64, 250_000, 400_000, 600_000, 900_000] {
                let o = open_amounts(100_000_000, lev, entry, 10).unwrap();
                for x in (1_000..entry).step_by(997) {
                    for fee in [0u64, 250_000] {
                        if !liquidation_due(o.margin, o.shares, entry, x, fee, 2_000, 50_000).unwrap() {
                            continue;
                        }
                        let l = liquidation_amounts(o.margin, o.shares, entry, x, fee, &rule).unwrap();
                        assert!(balanced(&l), "{lev} {entry} {x} {fee}: {l:?}");
                        assert!(l.penalty as i128 <= l.equity.max(0) / 2 + 1, "{l:?}");
                        if l.equity > 0 {
                            assert!(l.close_price >= l.bankruptcy_price && l.close_price <= x, "{l:?}");
                        }
                        if l.full {
                            assert!(l.to_trader as i128 <= l.equity.max(0), "{l:?}");
                        } else {
                            assert!(l.closed_shares > 0 && l.shares * 10 >= o.shares, "{l:?}");
                            assert!(!liquidation_due(l.margin, l.shares, entry, x, 0, 2_000, 50_000).unwrap(), "{l:?}");
                            let after = equity(l.margin, pnl(l.shares, entry, x).unwrap(), 0);
                            assert!(after >= l.equity - l.penalty as i128 - 2, "{l:?}");
                        }
                    }
                }
            }
        }
    }

    #[test]
    fn a_fully_paid_position_is_exempt_and_a_due_open_is_caught() {
        let o = open_amounts(100_000_000, 10_000, 500_000, 10).unwrap();
        assert!(fully_paid(o.margin, o.open_fee, 0, o.shares, 500_000).unwrap());
        assert_eq!(bankruptcy_price(o.margin, o.shares, 500_000, 1_500_000).unwrap(), 8_000);
        assert!(liquidation_due(o.margin, o.shares, 500_000, 15_000, 1_500_000, 2_000, 50_000).unwrap());
        assert!(!position_liquidatable(o.margin, o.open_fee, 0, o.shares, 500_000, 15_000, 1_500_000, 2_000, 50_000).unwrap());
        assert!(!position_liquidatable(o.margin, o.open_fee, 0, o.shares, 500_000, 0, 1_500_000, 2_000, 50_000).unwrap());
        let d = deleverage_amounts(M4, S4, E4, 450_000, 0, 1_000, 3_000).unwrap();
        assert!(fully_paid(d.margin, 400_000, 0, d.shares, E4).unwrap());
        let o2 = open_amounts(100_000_000, 20_000, 500_000, 10).unwrap();
        assert!(!fully_paid(o2.margin, o2.open_fee, 0, o2.shares, 500_000).unwrap());
        let at = |lev: u32, e: u64| {
            let o = open_amounts(100_000_000, lev, e, 10).unwrap();
            position_liquidatable(o.margin, o.open_fee, 0, o.shares, e, e, 0, 2_000, 50_000).unwrap()
        };
        assert!(at(20_000, 100_000));
        assert!(!at(15_000, 100_000));
        assert!(!at(20_000, 110_000));
        assert!(at(40_000, 200_000) && !at(40_000, 210_000));
        assert!(at(30_000, 150_000) && !at(30_000, 160_000));
        let o = open_amounts(100_000_000, 40_000, 20_000, 10).unwrap();
        assert!(!position_liquidatable(o.margin, o.open_fee, 0, o.shares, 20_000, 20_000, 0, 2_000, 0).unwrap());
    }

    #[test]
    fn floor_case_golden_values_match_the_typescript_mirror() {
        let cases = [
            ((99_900_000, 100_000, 0, 200_000_000, 500_000, 15_000, 1_500_000), (8_000, true, true, false)),
            ((99_800_000, 200_000, 0, 2_000_000_000, 100_000, 100_000, 0), (50_100, true, false, true)),
            ((99_850_000, 150_000, 0, 1_500_000_000, 100_000, 100_000, 0), (33_434, false, false, false)),
        ];
        for ((m, f, p, s, e, x, h), want) in cases {
            let got = (
                bankruptcy_price(m, s, e, h).unwrap(),
                liquidation_due(m, s, e, x, h, 2_000, 50_000).unwrap(),
                fully_paid(m, f, p, s, e).unwrap(),
                position_liquidatable(m, f, p, s, e, x, h, 2_000, 50_000).unwrap(),
            );
            assert_eq!(got, want);
        }
    }

    #[test]
    fn needs_closing_golden_values_match_the_typescript_mirror() {
        let cases = [
            ((99_600_000, 400_000, 0, 1_000_000_000, 400_000), true),
            ((99_900_000, 100_000, 0, 250_000_000, 400_000), false),
            ((99_899_999, 100_000, 0, 250_000_000, 400_000), true),
            ((99_000_000, 100_000, 900_000, 250_000_000, 400_000), false),
        ];
        for ((m, f, h, s, e), want) in cases {
            assert_eq!(needs_closing(m, f, h, s, e).unwrap(), want);
        }
    }

    #[test]
    fn the_insurance_takes_its_shares_rounded_down() {
        assert_eq!(insurance_share(400_000, 1_000, 0, 5_000).unwrap(), 40_000);
        assert_eq!(insurance_share(0, 1_000, 18_775_000, 5_000).unwrap(), 9_387_500);
        assert_eq!(insurance_share(999, 1_000, 999, 5_000).unwrap(), 99 + 499);
        assert_eq!(insurance_share(400_000, 0, 18_775_000, 0).unwrap(), 0);
        assert_eq!(lp_fee_income(1_000, 10_000, 3_000).unwrap(), 8_000);
        assert_eq!(lp_fee_income(1_000, 0, 0).unwrap(), 1_000);
    }

    #[test]
    fn only_a_loss_nothing_the_trader_paid_covers_is_unpaid() {
        assert_eq!(unpaid_loss(99_600_000, 400_000, 0, -110_000_000).unwrap(), 10_000_000);
        assert_eq!(unpaid_loss(99_600_000, 400_000, 1_000_000, -110_000_000).unwrap(), 9_000_000);
        assert_eq!(unpaid_loss(99_600_000, 400_000, 0, -50_000_000).unwrap(), 0);
        assert_eq!(unpaid_loss(99_600_000, 400_000, 0, 30_000_000).unwrap(), 0);
        let o = open_amounts(11_000 * USD, 10_000, 500_000, 10).unwrap();
        let loss = pnl(o.shares, 500_000, 0).unwrap();
        assert_eq!(-(o.margin as i128) - loss, 11 * USD as i128);
        assert_eq!(unpaid_loss(o.margin, o.open_fee, 0, loss).unwrap(), 0);
        assert!(fully_paid(o.margin, o.open_fee, 0, o.shares, 500_000).unwrap());
    }

    #[test]
    fn entry_margin_golden_values_match_the_typescript_mirror() {
        let s = [
            MarginStep { within_secs: 86_400, margin_bps: 3_333 },
            MarginStep { within_secs: 3_600, margin_bps: 5_000 },
            MarginStep { within_secs: 900, margin_bps: 6_666 },
        ];
        let off = [MarginStep::default(); 3];
        let cap = 5_000 * USD;
        let cases: [(&[MarginStep], i64, u16, u16, u64, u64, u64); 18] = [
            (&s, 200_000, 2_500, 2_500, 0, cap, 2_500),
            (&s, 86_400, 2_500, 2_500, 0, cap, 2_500),
            (&s, 86_399, 2_500, 2_500, 0, cap, 3_333),
            (&s, 3_600, 2_500, 2_500, 0, cap, 3_333),
            (&s, 3_599, 2_500, 2_500, 0, cap, 5_000),
            (&s, 900, 2_500, 2_500, 0, cap, 5_000),
            (&s, 899, 2_500, 2_500, 0, cap, 6_666),
            (&s, -5, 2_500, 2_500, 0, cap, 6_666),
            (&s, 200_000, 2_500, 2_500, 1_250 * USD, cap, 2_500),
            (&s, 200_000, 2_500, 2_500, 1_250 * USD + 1, cap, 2_501),
            (&s, 200_000, 2_500, 2_500, 2_500 * USD, cap, 3_334),
            (&s, 200_000, 2_500, 2_500, 5_000 * USD, cap, 5_000),
            (&s, 200_000, 2_500, 2_500, 6_000 * USD, cap, 5_000),
            (&s, 200_000, 2_500, 2_500, 1, 0, 5_000),
            (&s, 1_800, 2_500, 2_500, 2_500 * USD, cap, 5_834),
            (&s, 600, 2_500, 2_500, 5_000 * USD, cap, 9_166),
            (&s, 600, 2_500, 5_000, 5_000 * USD, cap, 10_000),
            (&off, -5, 0, 0, 5_000 * USD, cap, 2_500),
        ];
        for (steps, secs, start, addon, reserved, c, want) in cases {
            assert_eq!(entry_margin_bps(2_500, steps, secs, start, addon, reserved, c).unwrap(), want, "{secs} {reserved}");
        }
        let meets = |lev: u64, m: u64| 100 * USD * BPS >= (100 * USD * lev / BPS) * m;
        assert!(meets(30_000, 3_333) && meets(15_000, 6_666) && meets(20_000, 5_000));
        assert!(!meets(35_000, 3_333) && !meets(40_000, 2_501));
    }

    #[test]
    fn margin_steps_are_validated() {
        let s = |w: u32, m: u16| MarginStep { within_secs: w, margin_bps: m };
        assert!(MarginStep::valid_curve(2_500, &[s(86_400, 3_333), s(3_600, 5_000), s(900, 6_666)]));
        assert!(MarginStep::valid_curve(2_500, &[s(3_600, 5_000), s(0, 0), s(0, 0)]));
        assert!(MarginStep::valid_curve(2_500, &[MarginStep::default(); 3]));
        assert!(!MarginStep::valid_curve(2_500, &[s(3_600, 5_000), s(86_400, 3_333), s(0, 0)]));
        assert!(!MarginStep::valid_curve(2_500, &[s(86_400, 5_000), s(3_600, 3_333), s(0, 0)]));
        assert!(!MarginStep::valid_curve(2_500, &[s(86_400, 2_000), s(0, 0), s(0, 0)]));
        assert!(!MarginStep::valid_curve(2_500, &[s(86_400, 10_001), s(0, 0), s(0, 0)]));
        assert!(!MarginStep::valid_curve(2_500, &[s(0, 0), s(3_600, 5_000), s(0, 0)]));
        assert!(!MarginStep::valid_curve(2_500, &[s(3_600, 5_000), s(0, 6_000), s(0, 0)]));
        assert!(!MarginStep::valid_curve(2_500, &[s(3_600, 5_000), s(3_600, 6_000), s(0, 0)]));
    }

    #[test]
    fn the_floor_scales_with_the_entry_price() {
        let cases = [
            ((0, 1_500, 500_000), 75_000),
            ((0, 1_500, 100_000), 15_000),
            ((50_000, 1_500, 100_000), 50_000),
            ((50_000, 1_500, 500_000), 75_000),
            ((0, 1_500, 333_333), 50_000),
            ((0, 0, 500_000), 0),
            ((0, 1_500, 1), 1),
        ];
        for ((fixed, bps, entry), want) in cases {
            assert_eq!(liq_floor_for(fixed, bps, entry).unwrap(), want);
        }
    }

    #[test]
    fn scaled_floor_golden_values_match_the_typescript_mirror() {
        let o = open_amounts(100 * USD, 15_000, 100_000, 10).unwrap();
        let floor = liq_floor_for(0, 1_500, 100_000).unwrap();
        let due = |x: u64, f: u64| liquidation_due(o.margin, o.shares, 100_000, x, 0, 2_000, f).unwrap();
        assert!(due(48_433, floor) && !due(48_434, floor));
        assert!(due(66_867, 50_000) && !due(66_868, 50_000));
        assert!(due(41_791, 0) && !due(41_792, 0));
        let rule = LiquidationRule {
            maint_bps: 2_000,
            floor,
            partial: true,
            target_bps: 4_000,
            penalty_bps: 2_500,
            min_remaining_bps: 1_000,
            min_partial_value: 10 * USD,
            profit_fee_bps: 1_000,
            protocol_share_bps: 3_000,
        };
        let l = liquidation_amounts(o.margin, o.shares, 100_000, 48_433, 0, &rule).unwrap();
        assert_eq!(
            (l.full, l.closed_shares, l.shares, l.margin, l.penalty, l.close_price, l.lp_delta),
            (false, 857_159_184, 642_840_816, 52_434_596, 3_214_276, 44_683, 47_415_404)
        );
        assert!(balanced(&l));
        let rest = |x: u64| liquidation_due(l.margin, l.shares, 100_000, x, 0, 2_000, floor).unwrap();
        assert!(!rest(48_433) && !rest(33_434) && rest(33_433));
        let o4 = open_amounts(100 * USD, 40_000, 100_000, 10).unwrap();
        let at_open = |f: u64| {
            position_liquidatable(o4.margin, o4.open_fee, 0, o4.shares, 100_000, 100_000, 0, 2_000, f).unwrap()
        };
        assert!(!at_open(floor) && at_open(50_000));
        let o2 = open_amounts(100 * USD, 20_000, 500_000, 10).unwrap();
        let f50 = liq_floor_for(0, 1_500, 500_000).unwrap();
        let due2 = |x: u64, f: u64| liquidation_due(o2.margin, o2.shares, 500_000, x, 0, 2_000, f).unwrap();
        assert!(due2(325_500, f50) && !due2(325_501, f50));
        assert!(due2(313_125, 0) && !due2(313_126, 0));
    }

    #[test]
    fn liquidation_golden_values_match_the_typescript_mirror() {
        let rule = liq_rule(true, 5_000, 50_000);
        let cases = [
            ((M4, S4, E4, 375_500, 0), (false, 500_000_000, 68_575_000, 18_775_000, 0, 31_025_000)),
            ((M4, S4, E4, 310_000, 0), (true, 1_000_000_000, 0, 4_800_000, 4_800_000, 94_800_000)),
            ((M4, S4, E4, 100_000, 0), (true, 1_000_000_000, 0, 0, 0, 99_600_000)),
        ];
        for ((m, s, e, x, f), want) in cases {
            let l = liquidation_amounts(m, s, e, x, f, &rule).unwrap();
            assert_eq!((l.full, l.closed_shares, l.margin, l.penalty, l.to_trader, l.lp_delta), want);
        }
    }
}
