use anchor_lang::prelude::*;

use crate::constants::*;

#[account]
#[derive(InitSpace, Debug)]
pub struct Config {
    pub admin: Pubkey,
    pub operator: Pubkey,
    pub price_signer: Pubkey,
    pub usdc_mint: Pubkey,
    pub treasury: Pubkey,
    pub max_leverage_bps: u32,
    pub entry_margin_bps: u16,
    pub margin_steps: [MarginStep; MARGIN_STEPS],
    pub oi_margin_start_bps: u16,
    pub oi_margin_addon_bps: u16,
    pub maint_margin_bps: u16,
    pub open_fee_bps: u16,
    pub profit_fee_bps: u16,
    pub protocol_share_bps: u16,
    pub holding_fee_bps_per_day: u16,
    pub market_cap_bps: u16,
    pub max_price_age_secs: u16,
    pub settle_window_secs: u32,
    pub closing_window_secs: u32,
    pub liq_floor: u32,
    pub liq_floor_entry_bps: u16,
    pub liq_target_bps: u16,
    pub liq_penalty_bps: u16,
    pub liq_min_remaining_bps: u16,
    pub liq_min_partial_value: u64,
    pub liq_partial: bool,
    pub insurance_fee_bps: u16,
    pub insurance_penalty_bps: u16,
    pub min_margin: u64,
    pub faucet_daily_limit: u64,
    pub paused: bool,
    pub bump: u8,
    pub mint_authority_bump: u8,
    pub side_cap_bps: u16,
    pub min_hold_secs: u32,
    pub min_open_price: u32,
    pub max_open_price: u32,
    pub tiers: [RiskTier; RISK_TIERS],
}

impl Config {
    pub fn risk(&self, tier: u8) -> Result<RiskTier> {
        if tier == 0 {
            return Ok(RiskTier {
                max_leverage_bps: self.max_leverage_bps,
                entry_margin_bps: self.entry_margin_bps,
                margin_steps: self.margin_steps,
                maint_margin_bps: self.maint_margin_bps,
                market_cap_bps: self.market_cap_bps,
                side_cap_bps: self.side_cap_bps,
                liq_floor_entry_bps: self.liq_floor_entry_bps,
                liq_target_bps: self.liq_target_bps,
                liq_penalty_bps: self.liq_penalty_bps,
                insurance_cap: u64::MAX,
            });
        }
        let t = self
            .tiers
            .get(tier as usize - 1)
            .copied()
            .ok_or(error!(crate::error::VaultError::InvalidRiskTier))?;
        require!(t.max_leverage_bps > 0, crate::error::VaultError::InvalidRiskTier);
        Ok(t)
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, PartialEq, Eq, InitSpace, Debug)]
pub struct RiskTier {
    pub max_leverage_bps: u32,
    pub entry_margin_bps: u16,
    pub margin_steps: [MarginStep; MARGIN_STEPS],
    pub maint_margin_bps: u16,
    pub market_cap_bps: u16,
    pub side_cap_bps: u16,
    pub liq_floor_entry_bps: u16,
    pub liq_target_bps: u16,
    pub liq_penalty_bps: u16,
    pub insurance_cap: u64,
}

impl RiskTier {
    pub fn valid(&self) -> bool {
        self.max_leverage_bps >= BPS as u32
            && self.max_leverage_bps <= MAX_LEVERAGE_LIMIT_BPS
            && self.maint_margin_bps > 0
            && self.entry_margin_bps > self.maint_margin_bps
            && (self.entry_margin_bps as u64) <= BPS
            && MarginStep::valid_curve(self.entry_margin_bps, &self.margin_steps)
            && self.market_cap_bps > 0
            && (self.market_cap_bps as u64) <= BPS
            && self.side_cap_bps <= self.market_cap_bps
            && self.liq_floor_entry_bps <= MAX_LIQ_FLOOR_ENTRY_BPS
            && self.liq_target_bps > self.maint_margin_bps
            && (self.liq_target_bps as u64) <= BPS
            && (self.liq_penalty_bps as u64) < BPS
    }
}

#[account]
#[derive(InitSpace, Debug)]
pub struct TraderState {
    pub owner: Pubkey,
    pub last_nonce: u64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum SourcePhase {
    Upcoming,
    Open,
    Closed,
    ResolvedYes,
    ResolvedNo,
    Voided,
}

impl SourcePhase {
    pub fn is_final(self) -> bool {
        matches!(self, SourcePhase::ResolvedYes | SourcePhase::ResolvedNo | SourcePhase::Voided)
    }
}

#[account]
#[derive(InitSpace, Debug)]
pub struct MarketRisk {
    pub market: Pubkey,
    pub mark: [u64; 2],
    pub index: [u64; 2],
    pub price_ts: i64,
    pub phase: SourcePhase,
    pub pushed_ts: i64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, Default, PartialEq, Eq, InitSpace)]
pub struct MarginStep {
    pub within_secs: u32,
    pub margin_bps: u16,
}

impl MarginStep {
    pub fn valid_curve(base_bps: u16, steps: &[MarginStep]) -> bool {
        let mut prev: Option<MarginStep> = None;
        let mut ended = false;
        for s in steps {
            if s.within_secs == 0 {
                if s.margin_bps != 0 {
                    return false;
                }
                ended = true;
                continue;
            }
            if ended || s.margin_bps < base_bps || s.margin_bps as u64 > BPS {
                return false;
            }
            if let Some(p) = prev {
                if s.within_secs >= p.within_secs || s.margin_bps < p.margin_bps {
                    return false;
                }
            }
            prev = Some(*s);
        }
        true
    }
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, PartialEq, Eq, InitSpace, Debug)]
pub struct BorrowCurve {
    pub start_ts: i64,
    pub min_bps_per_day: u16,
    pub kink_utilization_bps: u16,
    pub kink_bps_per_day: u16,
    pub max_bps_per_day: u16,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, PartialEq, Eq, InitSpace, Debug)]
pub struct KeeperReward {
    pub amount: u64,
    pub cap_bps: u16,
}

#[account]
#[derive(InitSpace, Debug)]
pub struct Pool {
    pub vault: Pubkey,
    pub insurance_vault: Pubkey,
    pub lp_mint: Pubkey,
    pub lp_assets: u64,
    pub reserved: u64,
    pub total_margin: u64,
    pub protocol_fees: u64,
    pub insurance: u64,
    pub open_positions: u64,
    pub total_volume: u64,
    pub bump: u8,
    pub vault_bump: u8,
    pub lp_mint_bump: u8,
    pub insurance_bump: u8,
    pub borrow_index: u128,
    pub borrow_index_ts: i64,
    pub borrow: BorrowCurve,
    pub keeper_reward: KeeperReward,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum MarketStatus {
    Active,
    ReduceOnly,
    Closed,
    Settling,
    Settled,
    Voided,
}

#[account]
#[derive(InitSpace, Debug)]
pub struct Market {
    pub market_id: [u8; 32],
    pub source: u8,
    pub outcome_count: u8,
    pub status: MarketStatus,
    pub winning_outcome: u8,
    pub close_ts: i64,
    pub reduce_only_ts: i64,
    pub created_ts: i64,
    pub resolved_ts: i64,
    pub settle_deadline: i64,
    pub reserved: u64,
    pub open_interest: u64,
    pub open_positions: u32,
    pub at_risk_positions: u32,
    pub closing_mark: [u64; 2],
    pub closing_price_ts: i64,
    pub closing_frozen_at: i64,
    pub bump: u8,
    #[max_len(MAX_SOURCE_ID_LEN)]
    pub source_id: String,
    pub side_reserved: [u64; 2],
    pub risk_tier: u8,
}

impl Market {
    pub fn side_reserved_after(&self, outcome: u8, amount: u64) -> Result<u64> {
        self.side_reserved
            .get(outcome as usize)
            .ok_or(error!(crate::error::VaultError::InvalidOutcome))?
            .checked_add(amount)
            .ok_or(error!(crate::error::VaultError::MathOverflow))
    }

    pub fn set_side_reserved(&mut self, outcome: u8, value: u64) -> Result<()> {
        let slot = self
            .side_reserved
            .get_mut(outcome as usize)
            .ok_or(error!(crate::error::VaultError::InvalidOutcome))?;
        *slot = value;
        Ok(())
    }

    pub fn release_side_reserved(&mut self, outcome: u8, amount: u64) {
        if let Some(slot) = self.side_reserved.get_mut(outcome as usize) {
            *slot = slot.saturating_sub(amount);
        }
    }

    pub fn phase(&self, now: i64) -> MarketStatus {
        match self.status {
            MarketStatus::Active if now >= self.reduce_only_ts => MarketStatus::ReduceOnly,
            s => s,
        }
    }

    pub fn is_trading(&self, now: i64) -> bool {
        matches!(self.phase(now), MarketStatus::Active | MarketStatus::ReduceOnly)
    }

    pub fn track_at_risk(&mut self, before: bool, after: bool) -> Result<()> {
        if before && !after {
            self.at_risk_positions = self
                .at_risk_positions
                .checked_sub(1)
                .ok_or(error!(crate::error::VaultError::MathOverflow))?;
        } else if !before && after {
            self.at_risk_positions = self
                .at_risk_positions
                .checked_add(1)
                .ok_or(error!(crate::error::VaultError::MathOverflow))?;
        }
        Ok(())
    }
}

impl Position {
    pub fn needs_closing(&self) -> Result<bool> {
        crate::math::needs_closing(self.margin, self.open_fee, self.holding_fee_paid, self.shares, self.entry_price)
    }

    pub fn keep_fee_share(&mut self, shares_before: u64, shares_after: u64) -> Result<()> {
        if shares_before == 0 || shares_after >= shares_before {
            return Ok(());
        }
        let closed = shares_before - shares_after;
        self.open_fee -= crate::math::mul_div_floor(self.open_fee, closed, shares_before)?;
        self.holding_fee_paid -= crate::math::mul_div_floor(self.holding_fee_paid, closed, shares_before)?;
        self.margin_added -= crate::math::mul_div_floor(self.margin_added, closed, shares_before)?;
        Ok(())
    }
}

#[account]
#[derive(InitSpace, Debug)]
pub struct Position {
    pub owner: Pubkey,
    pub market: Pubkey,
    pub rent_payer: Pubkey,
    pub nonce: u64,
    pub outcome: u8,
    pub bump: u8,
    pub shares: u64,
    pub entry_price: u64,
    pub notional: u64,
    pub margin: u64,
    pub max_payout: u64,
    pub open_fee: u64,
    pub holding_fee_paid: u64,
    pub margin_added: u64,
    pub leverage_bps: u32,
    pub opened_ts: i64,
    pub last_fee_ts: i64,
    pub borrow_index: u128,
}

#[account]
#[derive(InitSpace, Debug)]
pub struct FaucetClaim {
    pub user: Pubkey,
    pub window_start: i64,
    pub minted_today: u64,
    pub bump: u8,
}
