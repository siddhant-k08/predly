use anchor_lang::prelude::Pubkey;
use anchor_lang::{InstructionData, ToAccountMetas};
use anchor_lang::solana_program::instruction::Instruction;
use solana_signer::Signer;
use vault::{error::VaultError, MarginStep, RiskTier};

use crate::common::*;

fn deep() -> RiskTier {
    RiskTier {
        max_leverage_bps: 40_000,
        entry_margin_bps: 2_500,
        margin_steps: [MarginStep::default(); 3],
        maint_margin_bps: 2_000,
        market_cap_bps: 500,
        side_cap_bps: 0,
        liq_floor_entry_bps: 1_500,
        liq_target_bps: 4_000,
        liq_penalty_bps: 2_500,
        insurance_cap: 1_000 * USD,
    }
}

fn thin() -> RiskTier {
    RiskTier { max_leverage_bps: 15_000, entry_margin_bps: 6_600, maint_margin_bps: 4_000, market_cap_bps: 200, liq_target_bps: 6_000, insurance_cap: 0, ..deep() }
}

fn tiered() -> (Env, Pubkey, Pubkey) {
    let mut env = Env::with_pool_and(1_000_000 * USD, insurance_params);
    env.set_risk_tier(1, deep()).unwrap();
    env.set_risk_tier(2, thin()).unwrap();
    env.create_market_in_tier("TIER-DEEP", 2 * 86_400, 1).unwrap();
    env.create_market_in_tier("TIER-THIN", 2 * 86_400, 2).unwrap();
    (env, Env::market_address("TIER-DEEP"), Env::market_address("TIER-THIN"))
}

#[test]
fn each_market_takes_the_highest_leverage_its_tier_allows() {
    let (mut env, deep_market, thin_market) = tiered();
    assert_eq!(env.market_state(&deep_market).risk_tier, 1);
    assert_eq!(env.market_state(&thin_market).risk_tier, 2);
    let trader = env.user(100 * USD);
    env.open(&trader, &deep_market, 0, 10 * USD, 30_000, price(0.50)).unwrap();
    let res = env.open(&trader, &thin_market, 0, 10 * USD, 30_000, price(0.50));
    assert_vault_err(res.map(|_| Default::default()), VaultError::LeverageTooHigh);
    env.open(&trader, &thin_market, 0, 10 * USD, 15_000, price(0.50)).unwrap();
}

#[test]
fn the_same_position_is_liquidatable_in_a_thin_tier_and_safe_in_a_deep_one() {
    let (mut env, deep_market, thin_market) = tiered();
    let trader = env.user(300 * USD);
    let safe = env.open(&trader, &deep_market, 0, 100 * USD, 15_000, price(0.50)).unwrap();
    let at_risk = env.open(&trader, &thin_market, 0, 100 * USD, 15_000, price(0.50)).unwrap();
    assert_vault_err(env.liquidate(&safe, 260_000), VaultError::NotLiquidatable);
    env.liquidate(&at_risk, 260_000).unwrap();
}

#[test]
fn tiers_are_set_by_the_admin_within_range() {
    let mut env = Env::with_pool(1_000 * USD);
    assert_vault_err(env.set_risk_tier(0, deep()), VaultError::InvalidRiskTier);
    assert_vault_err(env.set_risk_tier(4, deep()), VaultError::InvalidRiskTier);
    assert_vault_err(env.set_risk_tier(1, RiskTier { maint_margin_bps: 2_500, ..deep() }), VaultError::InvalidRiskTier);
    assert_vault_err(env.set_risk_tier(1, RiskTier { side_cap_bps: 600, ..deep() }), VaultError::InvalidRiskTier);
    let rando = env.user(0);
    let ix = Instruction::new_with_bytes(
        vault::ID,
        &vault::instruction::SetRiskTier { index: 1, tier: deep() }.data(),
        vault::accounts::SetRiskTier { admin: rando.pubkey(), config: env.config }.to_account_metas(None),
    );
    assert_vault_err(env.send(&[ix], &rando, &[]), VaultError::Unauthorized);
    env.set_risk_tier(1, deep()).unwrap();
    assert_eq!(env.config_state().tiers[0], deep());
}

#[test]
fn a_market_can_only_use_a_tier_that_is_set_and_only_the_admin_moves_it() {
    let mut env = Env::with_pool(1_000 * USD);
    assert_vault_err(env.create_market_in_tier("TIER-NONE", 86_400, 3), VaultError::InvalidRiskTier);
    let market = env.create_market("TIER-MOVE", 86_400);
    assert_eq!(env.market_state(&market).risk_tier, 0);
    let admin = env.admin.insecure_clone();
    let ix = env.ix_set_market_tier(&admin.pubkey(), &market, 2);
    assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::InvalidRiskTier);
    env.set_risk_tier(2, thin()).unwrap();
    let rando = env.user(0);
    let ix = env.ix_set_market_tier(&rando.pubkey(), &market, 2);
    assert_vault_err(env.send(&[ix], &rando, &[]), VaultError::Unauthorized);
    let ix = env.ix_set_market_tier(&admin.pubkey(), &market, 2);
    env.send(&[ix], &admin, &[]).unwrap();
    assert_eq!(env.market_state(&market).risk_tier, 2);
}
