use anchor_lang::prelude::*;

use crate::{constants::*, error::VaultError, events::SnapshotPushed, state::*};

#[derive(Accounts)]
pub struct PushSnapshot<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,

    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = operator @ VaultError::Unauthorized,
    )]
    pub config: Box<Account<'info, Config>>,

    #[account(seeds = [MARKET_SEED, market.market_id.as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,

    #[account(
        init_if_needed,
        payer = operator,
        space = 8 + MarketRisk::INIT_SPACE,
        seeds = [MARKET_RISK_SEED, market.key().as_ref()],
        bump
    )]
    pub market_risk: Box<Account<'info, MarketRisk>>,

    pub system_program: Program<'info, System>,
}

pub fn snapshot_mark(risk: &MarketRisk, outcome: u8) -> Result<u64> {
    require!(!risk.phase.is_final(), VaultError::SnapshotHasResult);
    risk.mark
        .get(outcome as usize)
        .copied()
        .ok_or(error!(VaultError::InvalidOutcome))
}

pub fn handle_push_snapshot(
    ctx: Context<PushSnapshot>,
    mark: [u64; 2],
    index: [u64; 2],
    price_ts: i64,
    phase: SourcePhase,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(
        mark.iter().chain(index.iter()).all(|p| *p <= PRICE_SCALE),
        VaultError::InvalidPrice
    );
    require!(
        price_ts <= now.saturating_add(MAX_FUTURE_PRICE_SKEW_SECS),
        VaultError::StalePrice
    );
    let market = ctx.accounts.market.key();
    let risk = &mut ctx.accounts.market_risk;
    if risk.market != Pubkey::default() {
        require!(price_ts >= risk.price_ts, VaultError::SnapshotOutOfOrder);
        require!(!risk.phase.is_final() || phase == risk.phase, VaultError::SnapshotFinal);
    }
    risk.market = market;
    risk.mark = mark;
    risk.index = index;
    risk.price_ts = price_ts;
    risk.phase = phase;
    risk.pushed_ts = now;
    risk.bump = ctx.bumps.market_risk;
    emit!(SnapshotPushed {
        market,
        mark,
        index,
        price_ts,
        phase,
        ts: now,
    });
    Ok(())
}
