
use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::{
    constants::*,
    error::VaultError,
    events::{ConfigUpdated, MarketTierSet, PausedSet, ProtocolFeesCollected, RiskTierSet},
    instructions::initialize::ConfigParams,
    ops::{accrue_borrow, pay_from_vault},
    state::*,
};


#[derive(Accounts)]
pub struct ResizeConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    /// CHECK: the config PDA in the layout before an upgrade, which `Account<Config>` cannot read; the handler checks its owner, discriminator and stored admin.
    #[account(mut, seeds = [CONFIG_SEED], bump)]
    pub config: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handle_resize_config(ctx: Context<ResizeConfig>) -> Result<()> {
    let config = ctx.accounts.config.to_account_info();
    require_keys_eq!(*config.owner, crate::ID, VaultError::Unauthorized);
    let new_len = 8 + Config::INIT_SPACE;
    let old_len = {
        let data = config.try_borrow_data()?;
        require!(data.len() >= 40 && &data[..8] == Config::DISCRIMINATOR, VaultError::InvalidConfig);
        let stored: [u8; 32] = data[8..40].try_into().map_err(|_| error!(VaultError::InvalidConfig))?;
        require_keys_eq!(Pubkey::new_from_array(stored), ctx.accounts.admin.key(), VaultError::Unauthorized);
        data.len()
    };
    require!(old_len < new_len, VaultError::ConfigUpToDate);
    let rent = Rent::get()?.minimum_balance(new_len);
    let have = config.lamports();
    if rent > have {
        anchor_lang::system_program::transfer(
            CpiContext::new(
                anchor_lang::system_program::ID,
                anchor_lang::system_program::Transfer {
                    from: ctx.accounts.admin.to_account_info(),
                    to: config.clone(),
                },
            ),
            rent - have,
        )?;
    }
    config.resize(new_len)?;
    Ok(())
}

#[derive(Accounts)]
pub struct ResizePool<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ VaultError::Unauthorized)]
    pub config: Account<'info, Config>,

    /// CHECK: the pool PDA in the layout before an upgrade, which `Account<Pool>` cannot read; the handler checks its owner and discriminator.
    #[account(mut, seeds = [POOL_SEED], bump)]
    pub pool: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

fn grow_account<'info>(account: &AccountInfo<'info>, payer: &AccountInfo<'info>, discriminator: &[u8], new_len: usize) -> Result<()> {
    require_keys_eq!(*account.owner, crate::ID, VaultError::Unauthorized);
    let old_len = {
        let data = account.try_borrow_data()?;
        require!(data.len() >= 8 && &data[..8] == discriminator, anchor_lang::error::ErrorCode::AccountDiscriminatorMismatch);
        data.len()
    };
    require!(old_len < new_len, VaultError::AccountUpToDate);
    let rent = Rent::get()?.minimum_balance(new_len);
    let have = account.lamports();
    if rent > have {
        anchor_lang::system_program::transfer(
            CpiContext::new(
                anchor_lang::system_program::ID,
                anchor_lang::system_program::Transfer { from: payer.clone(), to: account.clone() },
            ),
            rent - have,
        )?;
    }
    account.resize(new_len)?;
    Ok(())
}

pub fn handle_resize_pool(ctx: Context<ResizePool>) -> Result<()> {
    grow_account(&ctx.accounts.pool.to_account_info(), &ctx.accounts.admin.to_account_info(), Pool::DISCRIMINATOR, 8 + Pool::INIT_SPACE)
}

#[derive(Accounts)]
pub struct UpgradePosition<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,

    /// CHECK: a position in the layout before an upgrade, which `Account<Position>` cannot read; the handler checks its owner and discriminator and only zero-extends it.
    #[account(mut)]
    pub position: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handle_upgrade_position(ctx: Context<UpgradePosition>) -> Result<()> {
    grow_account(&ctx.accounts.position.to_account_info(), &ctx.accounts.payer.to_account_info(), Position::DISCRIMINATOR, 8 + Position::INIT_SPACE)
}

#[derive(Accounts)]
pub struct SetBorrowCurve<'info> {
    pub admin: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ VaultError::Unauthorized)]
    pub config: Account<'info, Config>,

    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
}

pub fn handle_set_borrow_curve(ctx: Context<SetBorrowCurve>, curve: BorrowCurve) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(crate::math::valid_borrow_curve(&curve), VaultError::InvalidBorrowCurve);
    let pool = &mut ctx.accounts.pool;
    let started = pool.borrow.start_ts;
    if started == 0 {
        if curve.start_ts != 0 {
            require!(curve.start_ts >= now, VaultError::BorrowStartInvalid);
            pool.borrow_index = 0;
            pool.borrow_index_ts = curve.start_ts;
        }
    } else {
        require!(curve.start_ts == started, VaultError::BorrowStartInvalid);
        accrue_borrow(pool, now)?;
    }
    pool.borrow = curve;
    Ok(())
}

#[derive(Accounts)]
pub struct SetRiskTier<'info> {
    pub admin: Signer<'info>,

    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ VaultError::Unauthorized)]
    pub config: Account<'info, Config>,
}

pub fn handle_set_risk_tier(ctx: Context<SetRiskTier>, index: u8, tier: RiskTier) -> Result<()> {
    require!(index >= 1 && index as usize <= RISK_TIERS && tier.valid(), VaultError::InvalidRiskTier);
    ctx.accounts.config.tiers[index as usize - 1] = tier;
    emit!(RiskTierSet { index, tier, ts: Clock::get()?.unix_timestamp });
    Ok(())
}

#[derive(Accounts)]
pub struct SetMarketTier<'info> {
    pub admin: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ VaultError::Unauthorized)]
    pub config: Account<'info, Config>,

    #[account(mut, seeds = [MARKET_SEED, market.market_id.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
}

pub fn handle_set_market_tier(ctx: Context<SetMarketTier>, risk_tier: u8) -> Result<()> {
    ctx.accounts.config.risk(risk_tier)?;
    let market = &mut ctx.accounts.market;
    market.risk_tier = risk_tier;
    emit!(MarketTierSet { market: market.key(), risk_tier, ts: Clock::get()?.unix_timestamp });
    Ok(())
}

#[derive(Accounts)]
pub struct SetKeeperReward<'info> {
    pub admin: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ VaultError::Unauthorized)]
    pub config: Account<'info, Config>,

    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
}

pub fn handle_set_keeper_reward(ctx: Context<SetKeeperReward>, reward: KeeperReward) -> Result<()> {
    require!(
        reward.amount <= MAX_KEEPER_REWARD && reward.cap_bps <= MAX_KEEPER_REWARD_CAP_BPS,
        VaultError::InvalidKeeperReward
    );
    ctx.accounts.pool.keeper_reward = reward;
    Ok(())
}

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
