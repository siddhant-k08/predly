
use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    constants::*,
    error::VaultError,
    events::{ConfigUpdated, PausedSet, ProtocolFeesCollected},
    instructions::initialize::ConfigParams,
    ops::pay_from_vault,
    state::*,
};


#[derive(Accounts)]
pub struct SetConfig<'info> {
    pub admin: Signer<'info>,

    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ VaultError::Unauthorized,
    )]
    pub config: Account<'info, Config>,

    #[account(token::mint = config.usdc_mint)]
    pub treasury: Account<'info, TokenAccount>,
}

pub fn handle_set_config(ctx: Context<SetConfig>, params: ConfigParams) -> Result<()> {
    params.validate()?;
    let config = &mut ctx.accounts.config;
    params.apply(config);
    config.treasury = ctx.accounts.treasury.key();
    emit!(ConfigUpdated {
        operator: config.operator,
        treasury: config.treasury,
        ts: Clock::get()?.unix_timestamp,
    });
    Ok(())
}


#[derive(Accounts)]
pub struct SetPaused<'info> {
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        constraint = authority.key() == config.admin || authority.key() == config.operator
            @ VaultError::Unauthorized,
    )]
    pub config: Account<'info, Config>,
}

pub fn handle_set_paused(ctx: Context<SetPaused>, paused: bool) -> Result<()> {
    ctx.accounts.config.paused = paused;
    emit!(PausedSet {
        paused,
        by: ctx.accounts.authority.key(),
        ts: Clock::get()?.unix_timestamp,
    });
    Ok(())
}


#[derive(Accounts)]
pub struct CollectProtocolFees<'info> {
    pub admin: Signer<'info>,

    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ VaultError::Unauthorized,
        has_one = usdc_mint,
        has_one = treasury,
    )]
    pub config: Box<Account<'info, Config>>,

    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault)]
    pub pool: Box<Account<'info, Pool>>,

    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,

    pub usdc_mint: Box<Account<'info, Mint>>,

    #[account(mut, token::mint = usdc_mint)]
    pub treasury: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_collect_protocol_fees(ctx: Context<CollectProtocolFees>) -> Result<()> {
    let amount = ctx.accounts.pool.protocol_fees;
    require!(amount > 0, VaultError::InvalidAmount);
    ctx.accounts.pool.protocol_fees = 0;
    pay_from_vault(
        &ctx.accounts.vault,
        &ctx.accounts.treasury,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.pool,
        amount,
    )?;
    emit!(ProtocolFeesCollected {
        treasury: ctx.accounts.treasury.key(),
        amount,
        ts: Clock::get()?.unix_timestamp,
    });
    Ok(())
}
