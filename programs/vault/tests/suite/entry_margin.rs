
use solana_signer::Signer;
use vault::{error::VaultError, ConfigParams, MarginStep};

use crate::common::*;

#[test]
fn the_entry_margin_steps_up_as_the_close_nears() {
    let mut env = Env::with_pool_and(1_000_000 * USD, dynamic_margin_params);
    let market = env.create_market("MARGIN-TIME", 2 * 86_400);
    let trader = env.user(10_000 * USD);
    let open = |env: &mut Env, lev: u32| env.open(&trader, &market, 0, 100 * USD, lev, price(0.50)).map(|_| Default::default());

    open(&mut env, 40_000).unwrap();
    env.warp(86_400);
    open(&mut env, 40_000).unwrap();
    env.warp(1);
    assert_vault_err(open(&mut env, 40_000), VaultError::LeverageTooHigh);
    open(&mut env, 30_000).unwrap();
    env.warp(86_399 - 3_599);
    assert_vault_err(open(&mut env, 30_000), VaultError::LeverageTooHigh);
    open(&mut env, 20_000).unwrap();
    env.warp(3_599 - 899);
    assert_vault_err(open(&mut env, 20_000), VaultError::LeverageTooHigh);
    open(&mut env, 15_000).unwrap();
}

#[test]
fn the_entry_margin_rises_as_the_market_cap_fills() {
    let mut env = Env::with_pool_and(100_000 * USD, dynamic_margin_params);
    let market = env.create_market("MARGIN-OI", 2 * 86_400);
    let whale = env.user(3_000 * USD);
    let trader = env.user(1_000 * USD);
    env.open(&whale, &market, 0, 1_000 * USD, 10_000, price(0.50)).unwrap();
    let res = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.50));
    assert_vault_err(res.map(|_| Default::default()), VaultError::LeverageTooHigh);
    env.open(&trader, &market, 0, 100 * USD, 35_000, price(0.50)).unwrap();
    env.open(&whale, &market, 0, 2_000 * USD, 10_000, price(0.50)).unwrap();
    let res = env.open(&trader, &market, 0, 100 * USD, 25_000, price(0.50));
    assert_vault_err(res.map(|_| Default::default()), VaultError::LeverageTooHigh);
    env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.50)).unwrap();
    assert_eq!(env.market_state(&market).reserved, 3_550 * USD);
}

#[test]
fn with_the_curve_off_the_entry_margin_stays_at_the_base_rate() {
    let mut env = Env::with_pool_and(100_000 * USD, phase1_params);
    let market = env.create_market("MARGIN-OFF", 600);
    let whale = env.user(3_600 * USD);
    let trader = env.user(100 * USD);
    env.open(&whale, &market, 0, 3_600 * USD, 10_000, price(0.50)).unwrap();
    env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.50)).unwrap();
    assert_eq!(env.market_state(&market).reserved, 4_000 * USD);
}

#[test]
fn the_entry_margin_curve_is_validated() {
    let mut env = Env::new();
    let admin = env.admin.insecure_clone();
    let good = dynamic_margin_params(env.operator.pubkey());
    let step = |w: u32, m: u16| MarginStep { within_secs: w, margin_bps: m };
    let bad: [ConfigParams; 4] = [
        ConfigParams { margin_steps: [step(3_600, 5_000), step(86_400, 3_333), step(0, 0)], ..good.clone() },
        ConfigParams { margin_steps: [step(86_400, 2_000), step(0, 0), step(0, 0)], ..good.clone() },
        ConfigParams { oi_margin_start_bps: 10_000, ..good.clone() },
        ConfigParams { oi_margin_addon_bps: 10_001, ..good.clone() },
    ];
    for params in bad {
        let ix = env.ix_set_config(&admin.pubkey(), params);
        assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::InvalidConfig);
    }
    let ix = env.ix_set_config(&admin.pubkey(), good.clone());
    env.send(&[ix], &admin, &[]).unwrap();
    let c = env.config_state();
    assert_eq!((c.margin_steps, c.oi_margin_start_bps, c.oi_margin_addon_bps), (good.margin_steps, 2_500, 2_500));
}
