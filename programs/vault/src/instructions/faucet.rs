
use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Mint, MintTo, Token, TokenAccount},
};

use crate::{constants::*, error::VaultError, events::FaucetMinted, state::*};

fn mint_test_usdc<'info>(
    mint: &Account<'info, Mint>,
    destination: &Account<'info, TokenAccount>,
    mint_authority: &UncheckedAccount<'info>,
    mint_authority_bump: u8,
    amount: u64,
) -> Result<()> {
    let bump = [mint_authority_bump];
    let seeds: &[&[u8]] = &[MINT_AUTHORITY_SEED, &bump];
    let signer_seeds = &[seeds];
    token::mint_to(
        CpiContext::new_with_signer(
            token::ID,
            MintTo {
                mint: mint.to_account_info(),
                to: destination.to_account_info(),
                authority: mint_authority.to_account_info(),
            },
            signer_seeds,
        ),
        amount,
    )
}


#[derive(Accounts)]
pub struct Faucet<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,

    pub user: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = usdc_mint)]
    pub config: Box<Account<'info, Config>>,

    #[account(mut)]
    pub usdc_mint: Box<Account<'info, Mint>>,

    /// CHECK: PDA mint authority of the test USDC mint; signs via seeds.
    #[account(seeds = [MINT_AUTHORITY_SEED], bump = config.mint_authority_bump)]
    pub mint_authority: UncheckedAccount<'info>,

    #[account(
        init_if_needed,
        payer = payer,
        space = 8 + FaucetClaim::INIT_SPACE,
        seeds = [FAUCET_SEED, user.key().as_ref()],
        bump
    )]
    pub claim: Box<Account<'info, FaucetClaim>>,

    #[account(
        init_if_needed,
        payer = payer,
        associated_token::mint = usdc_mint,
        associated_token::authority = user,
        associated_token::token_program = token_program,
    )]
    pub user_usdc: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn handle_faucet(ctx: Context<Faucet>, amount: u64) -> Result<()> {
    require!(amount > 0, VaultError::InvalidAmount);
    let now = Clock::get()?.unix_timestamp;

    let claim = &mut ctx.accounts.claim;
    if claim.user == Pubkey::default() {
        claim.user = ctx.accounts.user.key();
        claim.bump = ctx.bumps.claim;
    }
    if now < claim.window_start || now - claim.window_start >= SECONDS_PER_DAY {
        claim.window_start = now;
        claim.minted_today = 0;
    }
    let minted_today = claim
        .minted_today
        .checked_add(amount)
        .ok_or(error!(VaultError::MathOverflow))?;
    require!(
        minted_today <= ctx.accounts.config.faucet_daily_limit,
        VaultError::FaucetLimitExceeded
    );
    claim.minted_today = minted_today;

    mint_test_usdc(
        &ctx.accounts.usdc_mint,
        &ctx.accounts.user_usdc,
        &ctx.accounts.mint_authority,
        ctx.accounts.config.mint_authority_bump,
        amount,
    )?;

    emit!(FaucetMinted {
        user: ctx.accounts.user.key(),
        amount,
        minted_today,
        ts: now,
    });
    Ok(())
}


#[derive(Accounts)]
pub struct AdminMint<'info> {
    pub admin: Signer<'info>,

    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ VaultError::Unauthorized,
        has_one = usdc_mint,
    )]
    pub config: Box<Account<'info, Config>>,

    #[account(mut)]
    pub usdc_mint: Box<Account<'info, Mint>>,

    /// CHECK: PDA mint authority of the test USDC mint; signs via seeds.
    #[account(seeds = [MINT_AUTHORITY_SEED], bump = config.mint_authority_bump)]
    pub mint_authority: UncheckedAccount<'info>,

    #[account(mut, token::mint = usdc_mint)]
    pub destination: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
}

pub fn handle_admin_mint(ctx: Context<AdminMint>, amount: u64) -> Result<()> {
    require!(amount > 0, VaultError::InvalidAmount);
    mint_test_usdc(
        &ctx.accounts.usdc_mint,
        &ctx.accounts.destination,
        &ctx.accounts.mint_authority,
        ctx.accounts.config.mint_authority_bump,
        amount,
    )?;
    emit!(FaucetMinted {
        user: ctx.accounts.destination.owner,
        amount,
        minted_today: 0,
        ts: Clock::get()?.unix_timestamp,
    });
    Ok(())
}
