
use solana_signer::Signer;
use vault::{error::VaultError, ConfigParams};

use crate::common::*;

#[test]
fn a_floor_of_15_percent_of_entry_lets_4x_open_at_low_prices() {
    let mut env = Env::with_pool_and(1_000_000 * USD, phase1_params);
    let market = env.create_market("SCALED-OPEN", 3_600);
    let trader = env.user(1_000 * USD);
    env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.10)).unwrap();
    env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.05)).unwrap();

    let mut fixed = Env::with_pool_and(100_000 * USD, provisional_params);
    let market = fixed.create_market("SCALED-OPEN", 3_600);
    let trader = fixed.user(100 * USD);
    let res = fixed.open(&trader, &market, 0, 100 * USD, 40_000, price(0.10));
    assert_vault_err(res.map(|_| Default::default()), VaultError::OpenWouldBeLiquidatable);
}

#[test]
fn the_open_check_uses_the_scaled_floor_and_the_larger_of_two_floors() {
    let mut env = Env::with_pool_and(100_000 * USD, |op| ConfigParams {
        liq_floor_entry_bps: 2_500,
        ..phase1_params(op)
    });
    let market = env.create_market("SCALED-25", 3_600);
    let trader = env.user(1_000 * USD);
    let res = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.50));
    assert_vault_err(res.map(|_| Default::default()), VaultError::OpenWouldBeLiquidatable);
    env.open(&trader, &market, 0, 100 * USD, 35_000, price(0.50)).unwrap();

    let mut both = Env::with_pool_and(100_000 * USD, |op| ConfigParams {
        liq_floor: 50_000,
        ..phase1_params(op)
    });
    let market = both.create_market("SCALED-BOTH", 3_600);
    let trader = both.user(1_000 * USD);
    let res = both.open(&trader, &market, 0, 100 * USD, 20_000, price(0.10));
    assert_vault_err(res.map(|_| Default::default()), VaultError::OpenWouldBeLiquidatable);
    both.open(&trader, &market, 0, 100 * USD, 20_000, price(0.50)).unwrap();
}

#[test]
fn the_scaled_floor_liquidates_at_its_line_and_the_partial_restores_room() {
    let mut env = Env::with_pool_and(100_000 * USD, phase1_params);
    let market = env.create_market("SCALED-LIQ", 3_600);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 15_000, price(0.10)).unwrap();
    let pool_before = env.pool_state();

    assert_vault_err(env.liquidate(&p, 48_434), VaultError::NotLiquidatable);
    env.liquidate(&p, 48_433).unwrap();
    let after = env.position_state(&p);
    assert_eq!((after.shares, after.margin), (642_840_816, 52_434_596));
    assert_eq!(env.pool_state().lp_assets, pool_before.lp_assets + 47_415_404);
    assert_eq!(env.usdc(&trader.pubkey()), 0);

    assert_vault_err(env.liquidate(&p, 33_434), VaultError::NotLiquidatable);
    env.liquidate(&p, 33_433).unwrap();
    let again = env.position_state(&p);
    assert_eq!((again.shares, again.margin), (275_503_157, 26_604_513));
}

#[test]
fn the_floor_follows_each_positions_entry_price() {
    let mut env = Env::with_pool_and(100_000 * USD, phase1_params);
    let market = env.create_market("SCALED-50", 3_600);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.50)).unwrap();
    assert_vault_err(env.liquidate(&p, 325_501), VaultError::NotLiquidatable);
    let pool_before = env.pool_state();
    env.liquidate(&p, 325_500).unwrap();
    assert_eq!(env.position_state(&p).shares, 171_428_571, "a partial: 57% closes");
    assert_eq!(env.pool_state().lp_assets, pool_before.lp_assets + 44_171_430);
}

#[test]
fn the_scaled_floor_is_bounded_at_half_the_entry_price() {
    let mut env = Env::new();
    let admin = env.admin.insecure_clone();
    let mut params = phase1_params(env.operator.pubkey());
    params.liq_floor_entry_bps = 5_001;
    let ix = env.ix_set_config(&admin.pubkey(), params.clone());
    assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::InvalidConfig);
    params.liq_floor_entry_bps = 5_000;
    let ix = env.ix_set_config(&admin.pubkey(), params);
    env.send(&[ix], &admin, &[]).unwrap();
    assert_eq!(env.config_state().liq_floor_entry_bps, 5_000);
}

#[test]
fn a_1x_position_is_never_liquidated_under_the_phase1_settings() {
    let mut env = Env::with_pool_and(1_000_000 * USD, dynamic_margin_params);
    let market = env.create_market("SCALED-1X", 60 * 86_400);
    let trader = env.user(200 * USD);
    let cheap = env.open(&trader, &market, 0, 100 * USD, 10_000, price(0.10)).unwrap();
    let mid = env.open(&trader, &market, 1, 100 * USD, 10_000, price(0.50)).unwrap();
    env.warp(30 * 86_400);
    for p in [cheap, mid] {
        for mark in [price(0.05), 15_000, 10_000, 1, 0] {
            assert_vault_err(env.liquidate(&p, mark), VaultError::NotLiquidatable);
        }
        assert!(env.exists(&p));
    }
}
