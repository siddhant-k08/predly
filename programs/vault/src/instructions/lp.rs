
use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Burn, Mint, MintTo, Token, TokenAccount},
};

use crate::{
    constants::*,
    error::VaultError,
    events::{LpDeposited, LpWithdrawn},
    math::{lp_price_band, lp_shares_at_price, lp_usdc_at_price},
    ops::{accrue_borrow, pay_from_vault, pay_into_vault},
    quote::{verify_quote, PriceQuote},
    state::*,
};

pub struct LpQuote {
    pub action: u8,
    pub size: u64,
    pub price: u64,
    pub price_ts: i64,
    pub expiry: i64,
}

fn lp_share_price(
    instructions: &AccountInfo,
    config: &Config,
    pool: &Account<Pool>,
    lp_supply: u64,
    owner: Pubkey,
    q: &LpQuote,
) -> Result<u64> {
    let (low, high) = lp_price_band(pool.lp_assets, pool.reserved, pool.total_margin, lp_supply)?;
    if q.price == 0 {
        return Ok(if q.action == QUOTE_LP_DEPOSIT { high } else { low });
    }
    let now = Clock::get()?.unix_timestamp;
    require!(
        q.price_ts <= now.saturating_add(MAX_FUTURE_PRICE_SKEW_SECS)
            && now.saturating_sub(q.price_ts) <= config.max_price_age_secs as i64,
        VaultError::StalePrice
    );
    require!(now <= q.expiry, VaultError::QuoteExpired);
    let quote = PriceQuote {
        program: crate::ID,
        action: q.action,
        owner,
        market: pool.key(),
        position: Pubkey::default(),
        outcome: 0,
        price: q.price,
        max_size: q.size,
        price_ts: q.price_ts,
        expiry: q.expiry,
    };
    verify_quote(instructions, &config.price_signer, &quote)?;
    require!(q.price >= low && q.price <= high, VaultError::LpPriceOutOfBand);
    Ok(q.price)
}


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
    /// CHECK: the instructions sysvar, where the signed share price's Ed25519 check is read (P1-11).
    #[account(address = solana_sdk_ids::sysvar::instructions::ID)]
    pub instructions: UncheckedAccount<'info>,
}

pub fn handle_lp_deposit(ctx: Context<LpDeposit>, amount: u64, min_shares: u64, quote: LpQuote) -> Result<()> {
    require!(amount > 0, VaultError::InvalidAmount);
    accrue_borrow(&mut ctx.accounts.pool, Clock::get()?.unix_timestamp)?;
    require!(quote.action == QUOTE_LP_DEPOSIT && quote.size == amount, VaultError::QuoteMismatch);
    let share_price = lp_share_price(
        &ctx.accounts.instructions,
        &ctx.accounts.config,
        &ctx.accounts.pool,
        ctx.accounts.lp_mint.supply,
        ctx.accounts.owner.key(),
        &quote,
    )?;
    let shares = lp_shares_at_price(amount, share_price)?;
    require!(shares > 0, VaultError::InvalidAmount);
    require!(shares >= min_shares, VaultError::LpBelowMinimum);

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
    /// CHECK: the instructions sysvar, where the signed share price's Ed25519 check is read (P1-11).
    #[account(address = solana_sdk_ids::sysvar::instructions::ID)]
    pub instructions: UncheckedAccount<'info>,
}

pub fn handle_lp_withdraw(ctx: Context<LpWithdraw>, shares: u64, min_usdc: u64, quote: LpQuote) -> Result<()> {
    require!(shares > 0, VaultError::InvalidAmount);
    accrue_borrow(&mut ctx.accounts.pool, Clock::get()?.unix_timestamp)?;
    require!(quote.action == QUOTE_LP_WITHDRAW && quote.size == shares, VaultError::QuoteMismatch);
    let share_price = lp_share_price(
        &ctx.accounts.instructions,
        &ctx.accounts.config,
        &ctx.accounts.pool,
        ctx.accounts.lp_mint.supply,
        ctx.accounts.owner.key(),
        &quote,
    )?;
    let pool = &ctx.accounts.pool;
    let amount = lp_usdc_at_price(shares, share_price)?;
    require!(amount > 0, VaultError::InvalidAmount);
    require!(amount >= min_usdc, VaultError::LpBelowMinimum);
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
