
use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Burn, Mint, MintTo, Token, TokenAccount},
};

use crate::{
    constants::*,
    error::VaultError,
    events::{LpDeposited, LpWithdrawn},
    math::{lp_assets_for_shares, lp_shares_for_deposit},
    ops::{pay_from_vault, pay_into_vault},
    state::*,
};


#[derive(Accounts)]
pub struct LpDeposit<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,

    pub owner: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = usdc_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(
        mut,
        seeds = [POOL_SEED],
        bump = pool.bump,
        has_one = vault,
        has_one = lp_mint,
    )]
    pub pool: Box<Account<'info, Pool>>,

    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(mut)]
    pub lp_mint: Box<Account<'info, Mint>>,

    pub usdc_mint: Box<Account<'info, Mint>>,

    #[account(mut, token::mint = usdc_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,

    #[account(
        init_if_needed,
        payer = payer,
        associated_token::mint = lp_mint,
        associated_token::authority = owner,
        associated_token::token_program = token_program,
    )]
    pub owner_lp: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_lp_deposit(ctx: Context<LpDeposit>, amount: u64) -> Result<()> {
    require!(amount > 0, VaultError::InvalidAmount);
    let shares = lp_shares_for_deposit(
        amount,
        ctx.accounts.pool.lp_assets,
        ctx.accounts.lp_mint.supply,
    )?;
    require!(shares > 0, VaultError::InvalidAmount);

    pay_into_vault(
        &ctx.accounts.owner_usdc,
        &ctx.accounts.vault,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.owner,
        amount,
    )?;

    let bump = [ctx.accounts.pool.bump];
    let seeds: &[&[u8]] = &[POOL_SEED, &bump];
    let signer_seeds = &[seeds];
    token::mint_to(
        CpiContext::new_with_signer(
            token::ID,
            MintTo {
                mint: ctx.accounts.lp_mint.to_account_info(),
                to: ctx.accounts.owner_lp.to_account_info(),
                authority: ctx.accounts.pool.to_account_info(),
            },
            signer_seeds,
        ),
        shares,
    )?;

    let pool = &mut ctx.accounts.pool;
    pool.lp_assets = pool
        .lp_assets
        .checked_add(amount)
        .ok_or(error!(VaultError::MathOverflow))?;

    emit!(LpDeposited {
        owner: ctx.accounts.owner.key(),
        amount,
        shares,
        lp_assets: pool.lp_assets,
        lp_supply: ctx
            .accounts
            .lp_mint
            .supply
            .checked_add(shares)
            .ok_or(error!(VaultError::MathOverflow))?,
        ts: Clock::get()?.unix_timestamp,
    });
    Ok(())
}


#[derive(Accounts)]
pub struct LpWithdraw<'info> {
    pub owner: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = usdc_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(
        mut,
        seeds = [POOL_SEED],
        bump = pool.bump,
        has_one = vault,
        has_one = lp_mint,
    )]
    pub pool: Box<Account<'info, Pool>>,

    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(mut)]
    pub lp_mint: Box<Account<'info, Mint>>,

    pub usdc_mint: Box<Account<'info, Mint>>,

    #[account(mut, token::mint = lp_mint, token::authority = owner)]
    pub owner_lp: Box<Account<'info, TokenAccount>>,

    #[account(mut, token::mint = usdc_mint, token::authority = owner)]
    pub owner_usdc: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_lp_withdraw(ctx: Context<LpWithdraw>, shares: u64) -> Result<()> {
    require!(shares > 0, VaultError::InvalidAmount);
    let pool = &ctx.accounts.pool;
    let amount = lp_assets_for_shares(shares, pool.lp_assets, ctx.accounts.lp_mint.supply)?;
    require!(amount > 0, VaultError::InvalidAmount);
    let free = pool
        .lp_assets
        .checked_sub(pool.reserved)
        .ok_or(error!(VaultError::MathOverflow))?;
    require!(amount <= free, VaultError::InsufficientPoolLiquidity);

    token::burn(
        CpiContext::new(
            token::ID,
            Burn {
                mint: ctx.accounts.lp_mint.to_account_info(),
                from: ctx.accounts.owner_lp.to_account_info(),
                authority: ctx.accounts.owner.to_account_info(),
            },
        ),
        shares,
    )?;

    pay_from_vault(
        &ctx.accounts.vault,
        &ctx.accounts.owner_usdc,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.pool,
        amount,
    )?;

    let pool = &mut ctx.accounts.pool;
    pool.lp_assets = pool
        .lp_assets
        .checked_sub(amount)
        .ok_or(error!(VaultError::MathOverflow))?;

    emit!(LpWithdrawn {
        owner: ctx.accounts.owner.key(),
        amount,
        shares,
        lp_assets: pool.lp_assets,
        lp_supply: ctx
            .accounts
            .lp_mint
            .supply
            .checked_sub(shares)
            .ok_or(error!(VaultError::MathOverflow))?,
        ts: Clock::get()?.unix_timestamp,
    });
    Ok(())
}
