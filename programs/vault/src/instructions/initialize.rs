use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    constants::*, error::VaultError, events::ConfigUpdated, program::Vault, state::*,
};

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug, PartialEq, Eq)]
pub struct ConfigParams {
    pub operator: Pubkey,
    pub price_signer: Pubkey,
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
    pub side_cap_bps: u16,
    pub min_hold_secs: u32,
    pub min_open_price: u32,
    pub max_open_price: u32,
}

impl ConfigParams {
    pub fn validate(&self) -> Result<()> {
        let valid = self.operator != Pubkey::default()
            && self.price_signer != Pubkey::default()
            && self.price_signer != self.operator
            && self.max_leverage_bps >= BPS as u32
            && self.max_leverage_bps <= MAX_LEVERAGE_LIMIT_BPS
            && self.maint_margin_bps > 0
            && self.entry_margin_bps > self.maint_margin_bps
            && (self.entry_margin_bps as u64) <= BPS
            && MarginStep::valid_curve(self.entry_margin_bps, &self.margin_steps)
            && (self.oi_margin_start_bps as u64) < BPS
            && (self.oi_margin_addon_bps as u64) <= BPS
            && self.open_fee_bps <= MAX_OPEN_FEE_BPS
            && self.profit_fee_bps <= MAX_PROFIT_FEE_BPS
            && (self.protocol_share_bps as u64) <= BPS
            && self.holding_fee_bps_per_day <= MAX_HOLDING_FEE_BPS_PER_DAY
            && self.market_cap_bps > 0
            && (self.market_cap_bps as u64) <= BPS
            && self.max_price_age_secs >= MIN_PRICE_AGE_SECS
            && self.max_price_age_secs <= MAX_PRICE_AGE_SECS
            && self.settle_window_secs >= MIN_SETTLE_WINDOW_SECS
            && self.settle_window_secs <= MAX_SETTLE_WINDOW_SECS
            && self.closing_window_secs >= MIN_CLOSING_WINDOW_SECS
            && self.closing_window_secs <= MAX_CLOSING_WINDOW_SECS
            && self.liq_floor <= MAX_LIQ_FLOOR
            && self.liq_floor_entry_bps <= MAX_LIQ_FLOOR_ENTRY_BPS
            && (self.liq_penalty_bps as u64) <= BPS
            && (self.liq_min_remaining_bps as u64) < BPS
            && (self.insurance_fee_bps as u64) <= BPS
            && (self.insurance_penalty_bps as u64) <= BPS
            && (!self.liq_partial
                || (self.liq_target_bps > self.maint_margin_bps
                    && (self.liq_target_bps as u64) <= BPS
                    && (self.liq_penalty_bps as u64) < BPS))
            && self.min_margin > 0
            && self.side_cap_bps <= self.market_cap_bps
            && self.min_hold_secs <= MAX_MIN_HOLD_SECS
            && ((self.min_open_price == 0 && self.max_open_price == 0)
                || (self.min_open_price > 0
                    && self.min_open_price < self.max_open_price
                    && (self.max_open_price as u64) < PRICE_SCALE));
        require!(valid, VaultError::InvalidConfig);
        Ok(())
    }

    pub fn apply(&self, config: &mut Config) {
        config.operator = self.operator;
        config.price_signer = self.price_signer;
        config.max_leverage_bps = self.max_leverage_bps;
        config.entry_margin_bps = self.entry_margin_bps;
        config.margin_steps = self.margin_steps;
        config.oi_margin_start_bps = self.oi_margin_start_bps;
        config.oi_margin_addon_bps = self.oi_margin_addon_bps;
        config.maint_margin_bps = self.maint_margin_bps;
        config.open_fee_bps = self.open_fee_bps;
        config.profit_fee_bps = self.profit_fee_bps;
        config.protocol_share_bps = self.protocol_share_bps;
        config.holding_fee_bps_per_day = self.holding_fee_bps_per_day;
        config.market_cap_bps = self.market_cap_bps;
        config.max_price_age_secs = self.max_price_age_secs;
        config.settle_window_secs = self.settle_window_secs;
        config.closing_window_secs = self.closing_window_secs;
        config.liq_floor = self.liq_floor;
        config.liq_floor_entry_bps = self.liq_floor_entry_bps;
        config.liq_target_bps = self.liq_target_bps;
        config.liq_penalty_bps = self.liq_penalty_bps;
        config.liq_min_remaining_bps = self.liq_min_remaining_bps;
        config.liq_min_partial_value = self.liq_min_partial_value;
        config.liq_partial = self.liq_partial;
        config.insurance_fee_bps = self.insurance_fee_bps;
        config.insurance_penalty_bps = self.insurance_penalty_bps;
        config.min_margin = self.min_margin;
        config.faucet_daily_limit = self.faucet_daily_limit;
        config.side_cap_bps = self.side_cap_bps;
        config.min_hold_secs = self.min_hold_secs;
        config.min_open_price = self.min_open_price;
        config.max_open_price = self.max_open_price;
    }
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        init,
        payer = admin,
        space = 8 + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump
    )]
    pub config: Box<Account<'info, Config>>,

    #[account(
        init,
        payer = admin,
        space = 8 + Pool::INIT_SPACE,
        seeds = [POOL_SEED],
        bump
    )]
    pub pool: Box<Account<'info, Pool>>,

    #[account(constraint = usdc_mint.decimals == USDC_DECIMALS @ VaultError::InvalidMintDecimals)]
    pub usdc_mint: Box<Account<'info, Mint>>,

    /// CHECK: PDA that is the test-USDC mint authority (used by `faucet`). Only its bump is stored.
    #[account(seeds = [MINT_AUTHORITY_SEED], bump)]
    pub mint_authority: UncheckedAccount<'info>,

    #[account(
        init,
        payer = admin,
        seeds = [VAULT_SEED],
        bump,
        token::mint = usdc_mint,
        token::authority = pool,
        token::token_program = token_program,
    )]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(
        init,
        payer = admin,
        seeds = [INSURANCE_SEED],
        bump,
        token::mint = usdc_mint,
        token::authority = pool,
        token::token_program = token_program,
    )]
    pub insurance_vault: Box<Account<'info, TokenAccount>>,

    #[account(
        init,
        payer = admin,
        seeds = [LP_MINT_SEED],
        bump,
        mint::decimals = USDC_DECIMALS,
        mint::authority = pool,
        mint::token_program = token_program,
    )]
    pub lp_mint: Box<Account<'info, Mint>>,

    #[account(token::mint = usdc_mint)]
    pub treasury: Box<Account<'info, TokenAccount>>,

    #[account(constraint = program.programdata_address()? == Some(program_data.key()) @ VaultError::Unauthorized)]
    pub program: Program<'info, Vault>,

    #[account(constraint = program_data.upgrade_authority_address == Some(admin.key()) @ VaultError::Unauthorized)]
    pub program_data: Account<'info, ProgramData>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_initialize(ctx: Context<Initialize>, params: ConfigParams) -> Result<()> {
    params.validate()?;

    let config = &mut ctx.accounts.config;
    config.admin = ctx.accounts.admin.key();
    config.usdc_mint = ctx.accounts.usdc_mint.key();
    config.treasury = ctx.accounts.treasury.key();
    params.apply(config);
    config.paused = false;
    config.bump = ctx.bumps.config;
    config.mint_authority_bump = ctx.bumps.mint_authority;

    let pool = &mut ctx.accounts.pool;
    pool.vault = ctx.accounts.vault.key();
    pool.insurance_vault = ctx.accounts.insurance_vault.key();
    pool.lp_mint = ctx.accounts.lp_mint.key();
    pool.lp_assets = 0;
    pool.reserved = 0;
    pool.total_margin = 0;
    pool.protocol_fees = 0;
    pool.insurance = 0;
    pool.open_positions = 0;
    pool.total_volume = 0;
    pool.bump = ctx.bumps.pool;
    pool.vault_bump = ctx.bumps.vault;
    pool.lp_mint_bump = ctx.bumps.lp_mint;
    pool.insurance_bump = ctx.bumps.insurance_vault;

    emit!(ConfigUpdated {
        operator: config.operator,
        treasury: config.treasury,
        ts: Clock::get()?.unix_timestamp,
    });
    Ok(())
}
