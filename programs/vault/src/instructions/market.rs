
use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::VaultError,
    events::{MarketClosed, MarketCreated, MarketResolved, MarketTierSet},
    ops::accrue_borrow,
    state::*,
};

pub fn market_id_for(source: u8, source_id: &str) -> [u8; 32] {
    solana_sha256_hasher::hashv(&[&[source], source_id.as_bytes()]).to_bytes()
}


#[derive(Accounts)]
#[instruction(market_id: [u8; 32])]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,

    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = operator @ VaultError::Unauthorized,
    )]
    pub config: Account<'info, Config>,

    #[account(
        init,
        payer = operator,
        space = 8 + Market::INIT_SPACE,
        seeds = [MARKET_SEED, market_id.as_ref()],
        bump
    )]
    pub market: Account<'info, Market>,

    pub system_program: Program<'info, System>,
}

pub fn handle_create_market(
    ctx: Context<CreateMarket>,
    market_id: [u8; 32],
    source: u8,
    source_id: String,
    close_ts: i64,
    reduce_only_ts: i64,
    risk_tier: u8,
) -> Result<()> {
    ctx.accounts.config.risk(risk_tier)?;
    require!(
        !source_id.is_empty() && source_id.len() <= MAX_SOURCE_ID_LEN,
        VaultError::InvalidSourceId
    );
    require!(
        market_id_for(source, &source_id) == market_id,
        VaultError::InvalidMarketId
    );
    let now = Clock::get()?.unix_timestamp;
    require!(close_ts > now, VaultError::CloseTimeInPast);
    require!(
        reduce_only_ts > now && reduce_only_ts <= close_ts,
        VaultError::InvalidReduceOnlyTime
    );

    let market = &mut ctx.accounts.market;
    market.market_id = market_id;
    market.source = source;
    market.outcome_count = OUTCOME_COUNT;
    market.status = MarketStatus::Active;
    market.winning_outcome = NO_OUTCOME;
    market.close_ts = close_ts;
    market.reduce_only_ts = reduce_only_ts;
    market.created_ts = now;
    market.resolved_ts = 0;
    market.settle_deadline = 0;
    market.reserved = 0;
    market.side_reserved = [0, 0];
    market.open_interest = 0;
    market.open_positions = 0;
    market.at_risk_positions = 0;
    market.closing_mark = [0, 0];
    market.closing_price_ts = 0;
    market.closing_frozen_at = 0;
    market.bump = ctx.bumps.market;
    market.source_id = source_id.clone();
    market.risk_tier = risk_tier;

    emit!(MarketCreated {
        market: market.key(),
        market_id,
        source,
        source_id,
        close_ts,
        reduce_only_ts,
        ts: now,
    });
    if risk_tier != 0 {
        emit!(MarketTierSet { market: market.key(), risk_tier, ts: now });
    }
    Ok(())
}


#[derive(Accounts)]
pub struct OperatorMarket<'info> {
    pub operator: Signer<'info>,

    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = operator @ VaultError::Unauthorized,
    )]
    pub config: Account<'info, Config>,

    #[account(mut, seeds = [MARKET_SEED, market.market_id.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,
}

pub fn handle_close_market(ctx: Context<OperatorMarket>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let market = &mut ctx.accounts.market;
    require!(market.is_trading(now), VaultError::MarketClosed);
    market.status = MarketStatus::Closed;
    emit!(MarketClosed { market: market.key(), ts: now });
    Ok(())
}

#[derive(Accounts)]
pub struct ResolveMarket<'info> {
    pub operator: Signer<'info>,

    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = operator @ VaultError::Unauthorized,
    )]
    pub config: Account<'info, Config>,

    #[account(mut, seeds = [MARKET_SEED, market.market_id.as_ref()], bump = market.bump)]
    pub market: Account<'info, Market>,

    #[account(seeds = [MARKET_RISK_SEED, market.key().as_ref()], bump = market_risk.bump, has_one = market)]
    pub market_risk: Account<'info, MarketRisk>,

    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Option<Account<'info, Pool>>,
}

pub fn handle_resolve_market(ctx: Context<ResolveMarket>) -> Result<()> {
    let (winning_outcome, void) = match ctx.accounts.market_risk.phase {
        SourcePhase::ResolvedYes => (0, false),
        SourcePhase::ResolvedNo => (1, false),
        SourcePhase::Voided => (NO_OUTCOME, true),
        _ => return err!(VaultError::SourceNotFinal),
    };
    let now = Clock::get()?.unix_timestamp;
    let market = &mut ctx.accounts.market;
    require!(
        matches!(market.status, MarketStatus::Active | MarketStatus::Closed),
        VaultError::MarketAlreadyResolved
    );
    if void {
        market.status = MarketStatus::Voided;
        market.winning_outcome = NO_OUTCOME;
    } else {
        require!(
            winning_outcome < market.outcome_count,
            VaultError::InvalidOutcome
        );
        require!(
            market.status == MarketStatus::Closed || now >= market.close_ts,
            VaultError::MarketNotPastClose
        );
        market.status = if market.open_positions == 0 {
            MarketStatus::Settled
        } else {
            MarketStatus::Settling
        };
        market.winning_outcome = winning_outcome;
    }
    market.resolved_ts = now;
    if let Some(pool) = ctx.accounts.pool.as_mut() {
        accrue_borrow(pool, now)?;
        market.resolved_borrow_index = pool.borrow_index;
    }
    market.settle_deadline = now.saturating_add(ctx.accounts.config.settle_window_secs as i64);
    emit!(MarketResolved {
        market: market.key(),
        status: market.status,
        winning_outcome: market.winning_outcome,
        open_positions: market.open_positions,
        settle_deadline: market.settle_deadline,
        ts: now,
    });
    Ok(())
}
