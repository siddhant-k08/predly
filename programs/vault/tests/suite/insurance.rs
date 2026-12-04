
use anchor_lang::prelude::Pubkey;
use solana_signer::Signer;
use vault::{error::VaultError, math, ConfigParams, MarginStep, RiskTier};

use crate::common::*;

fn rule() -> math::LiquidationRule {
    math::LiquidationRule {
        maint_bps: 2_000,
        floor: 60_000,
        partial: true,
        target_bps: 4_000,
        penalty_bps: 2_500,
        min_remaining_bps: 1_000,
        min_partial_value: 10 * USD,
        profit_fee_bps: 1_000,
        protocol_share_bps: 3_000,
    }
}

fn seeding_params(operator: Pubkey) -> ConfigParams {
    ConfigParams { insurance_fee_bps: 10_000, ..insurance_params(operator) }
}

#[test]
fn fees_and_penalties_fund_the_insurance() {
    let mut env = Env::with_pool_and(1_000_000 * USD, insurance_params);
    let market = env.create_market("INS-FEES", 2 * 86_400);
    let trader = env.user(200 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    assert_eq!(env.pool_state().insurance, 40_000, "10% of the $0.40 open fee");

    let pos = env.position_state(&p);
    let l = math::liquidation_amounts(pos.margin, pos.shares, pos.entry_price, 375_500, 0, &rule()).unwrap();
    assert!(!l.full && l.penalty > 0);
    env.liquidate(&p, 375_500).unwrap();
    let fees = math::lp_fee_income(l.holding_fee, l.profit_fee, l.to_protocol).unwrap();
    let mut want = 40_000 + math::insurance_share(fees, 1_000, l.penalty, 5_000).unwrap();
    assert_eq!(env.pool_state().insurance, want);

    env.warp(86_400);
    let pos = env.position_state(&p);
    let fee = math::holding_fee(pos.notional, 5, pos.last_fee_ts, env.now()).unwrap().min(pos.margin);
    assert!(fee > 0);
    let ix = env.ix_add_margin(&trader.pubkey(), &p, 10 * USD);
    env.send(&[ix], &trader, &[]).unwrap();
    want += math::insurance_share(fee, 1_000, 0, 0).unwrap();
    assert_eq!(env.pool_state().insurance, want);

    env.warp(3_600);
    let pos = env.position_state(&p);
    let accrued = math::holding_fee(pos.notional, 5, pos.last_fee_ts, env.now()).unwrap();
    let c = math::close_amounts(pos.margin, pos.shares, pos.entry_price, price(0.45), accrued, 1_000, 3_000).unwrap();
    assert!(c.profit_fee > 0);
    env.close(&trader, &p, price(0.45)).unwrap();
    want += math::insurance_share(math::lp_fee_income(c.holding_fee, c.profit_fee, c.to_protocol).unwrap(), 1_000, 0, 0).unwrap();
    assert_eq!(env.pool_state().insurance, want);
    assert_eq!(env.token_balance(&env.insurance_vault), want, "held in the fund's own account");
}

#[test]
fn the_cut_to_1x_pays_the_fund_its_share() {
    let mut env = Env::with_pool_and(1_000_000 * USD, insurance_params);
    let market = env.create_market_reduce_only("INS-CUT", 3_600, 300);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
    let start = env.pool_state().insurance;
    assert_eq!(start, 20_000, "10% of the $0.20 open fee");
    env.warp(3_600 - 300);
    let pos = env.position_state(&p);
    let accrued = math::holding_fee(pos.notional, 5, pos.last_fee_ts, env.now()).unwrap();
    let d = math::deleverage_amounts(pos.margin, pos.shares, pos.entry_price, price(0.45), accrued, 1_000, 3_000).unwrap();
    assert!(d.profit_fee > 0);
    env.deleverage(&p, price(0.45)).unwrap();
    let share = math::insurance_share(math::lp_fee_income(d.holding_fee, d.profit_fee, d.to_protocol).unwrap(), 1_000, 0, 0).unwrap();
    assert_eq!(env.pool_state().insurance, start + share);
}

fn seeded(env: &mut Env, id: &str) -> (Pubkey, Pubkey, Pubkey) {
    let market = env.create_market(id, 2 * 86_400);
    let whale = env.user(11_000 * USD);
    let trader = env.user(100 * USD);
    let w = env.open(&whale, &market, 0, 11_000 * USD, 10_000, price(0.50)).unwrap();
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    assert_eq!(env.pool_state().insurance, 11_400_000);
    (market, w, p)
}

#[test]
fn a_loss_nothing_the_trader_paid_covers_is_paid_from_the_fund_first() {
    let mut env = Env::with_pool_and(1_000_000 * USD, seeding_params);
    let (_, _, p) = seeded(&mut env, "INS-GAP");
    let lp_before = env.pool_state().lp_assets;
    env.liquidate(&p, price(0.29)).unwrap();
    assert!(!env.exists(&p));
    let pool = env.pool_state();
    assert_eq!(pool.insurance, 1_400_000, "the fund paid the $10");
    assert_eq!(pool.lp_assets, lp_before + 99_600_000 + 10_000_000, "LPs booked the margin and the fund's $10");
}

#[test]
fn when_the_fund_runs_short_lps_bear_the_rest() {
    let mut env = Env::with_pool_and(1_000_000 * USD, seeding_params);
    let (_, _, p) = seeded(&mut env, "INS-SHORT");
    let lp_before = env.pool_state().lp_assets;
    env.liquidate(&p, price(0.10)).unwrap();
    let pool = env.pool_state();
    assert_eq!(pool.insurance, 0);
    assert_eq!(pool.lp_assets, lp_before + 99_600_000 + 11_400_000);
}

#[test]
fn a_settlement_loss_draws_on_the_fund_but_a_1x_loser_never_does() {
    let mut env = Env::with_pool_and(1_000_000 * USD, seeding_params);
    let (market, w, p) = seeded(&mut env, "INS-SETTLE");
    env.warp(2 * 86_400);
    env.close_market(&market).unwrap();
    env.resolve(&market, 1, false).unwrap();
    let relayer = env.user(0);
    env.settle(&relayer, &w).unwrap();
    assert_eq!(env.pool_state().insurance, 11_400_000);
    let lp_before = env.pool_state().lp_assets;
    env.settle(&relayer, &p).unwrap();
    let pool = env.pool_state();
    assert_eq!(pool.insurance, 0);
    assert_eq!(pool.lp_assets, lp_before + 99_600_000 + 11_400_000);
}

#[test]
fn the_insurance_shares_are_bounded_at_100_percent() {
    let mut env = Env::new();
    let admin = env.admin.insecure_clone();
    let good = insurance_params(env.operator.pubkey());
    for bad in [
        ConfigParams { insurance_fee_bps: 10_001, ..good.clone() },
        ConfigParams { insurance_penalty_bps: 10_001, ..good.clone() },
    ] {
        let ix = env.ix_set_config(&admin.pubkey(), bad);
        assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::InvalidConfig);
    }
    let all = ConfigParams { insurance_fee_bps: 10_000, insurance_penalty_bps: 10_000, ..good };
    let ix = env.ix_set_config(&admin.pubkey(), all);
    env.send(&[ix], &admin, &[]).unwrap();
    let c = env.config_state();
    assert_eq!((c.insurance_fee_bps, c.insurance_penalty_bps), (10_000, 10_000));
}

fn capped(cap: u64) -> RiskTier {
    RiskTier {
        max_leverage_bps: 40_000,
        entry_margin_bps: 2_500,
        margin_steps: [
            MarginStep { within_secs: 86_400, margin_bps: 3_333 },
            MarginStep { within_secs: 3_600, margin_bps: 5_000 },
            MarginStep { within_secs: 900, margin_bps: 6_666 },
        ],
        maint_margin_bps: 2_000,
        market_cap_bps: 500,
        side_cap_bps: 0,
        liq_floor_entry_bps: 1_500,
        liq_target_bps: 4_000,
        liq_penalty_bps: 2_500,
        insurance_cap: cap,
    }
}

fn seeded_in_tier(env: &mut Env, id: &str) -> (Pubkey, Pubkey) {
    env.create_market_in_tier(id, 2 * 86_400, 1).unwrap();
    let market = Env::market_address(id);
    let whale = env.user(11_000 * USD);
    let trader = env.user(100 * USD);
    env.open(&whale, &market, 0, 11_000 * USD, 10_000, price(0.50)).unwrap();
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    (market, p)
}

#[test]
fn a_market_draws_from_the_fund_only_up_to_its_tier_cap_and_lps_carry_the_rest() {
    let mut env = Env::with_pool_and(1_000_000 * USD, seeding_params);
    env.set_risk_tier(1, capped(4 * USD)).unwrap();
    let (market, p) = seeded_in_tier(&mut env, "INS-CAP");
    assert_eq!(env.pool_state().insurance, 11_400_000);
    let lp_before = env.pool_state().lp_assets;
    env.liquidate(&p, price(0.29)).unwrap();
    let pool = env.pool_state();
    assert_eq!(pool.insurance, 7_400_000, "the fund paid the market's $4 cap of the $10 gap");
    assert_eq!(env.market_state(&market).insurance_drawn, 4 * USD);
    assert_eq!(pool.lp_assets, lp_before + 99_600_000 + 4 * USD, "LPs booked the margin and the fund's $4 and carry the other $6");
}

#[test]
fn a_market_at_its_cap_draws_nothing_more_while_an_uncapped_market_still_draws() {
    let mut env = Env::with_pool_and(1_000_000 * USD, seeding_params);
    env.set_risk_tier(1, capped(4 * USD)).unwrap();
    let (market, p) = seeded_in_tier(&mut env, "INS-CAP-A");
    env.liquidate(&p, price(0.29)).unwrap();
    let second = env.user(100 * USD);
    let p2 = env.open(&second, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    let fund = env.pool_state().insurance;
    env.liquidate(&p2, price(0.29)).unwrap();
    assert_eq!(env.pool_state().insurance, fund, "the capped market drew nothing more");
    assert_eq!(env.market_state(&market).insurance_drawn, 4 * USD);

    let other = env.create_market("INS-CAP-B", 2 * 86_400);
    let third = env.user(100 * USD);
    let p3 = env.open(&third, &other, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    let fund = env.pool_state().insurance;
    env.liquidate(&p3, price(0.29)).unwrap();
    assert_eq!(env.pool_state().insurance, fund.saturating_sub(10 * USD), "a tier 0 market draws without a cap");
    assert_eq!(env.market_state(&other).insurance_drawn, fund.min(10 * USD));
}
