use solana_signer::Signer;
use vault::error::VaultError;

use crate::common::*;

fn open_err(res: std::result::Result<anchor_lang::prelude::Pubkey, litesvm::types::FailedTransactionMetadata>, e: VaultError) {
    match res {
        Ok(p) => panic!("expected {e:?}, opened {p}"),
        Err(err) => assert_vault_err(Err(err), e),
    }
}

fn with_limits(env: &mut Env, side_cap_bps: u16, min_hold_secs: u32) {
    let admin = env.admin.insecure_clone();
    let mut params = default_params(env.operator.pubkey());
    params.side_cap_bps = side_cap_bps;
    params.min_hold_secs = min_hold_secs;
    let ix = env.ix_set_config(&admin.pubkey(), params);
    env.send(&[ix], &admin, &[]).unwrap();
}

#[test]
fn each_side_is_capped_on_its_own_and_frees_up_on_close() {
    let mut env = Env::with_pool(10_000 * USD);
    with_limits(&mut env, 300, 0);
    let market = env.create_market("SIDE-CAP", 3_600);
    let trader = env.user(1_000 * USD);

    let yes = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
    let m = env.market_state(&market);
    assert!(m.side_reserved[0] > 290 * USD && m.side_reserved[0] <= 300 * USD, "{:?}", m.side_reserved);
    open_err(env.open(&trader, &market, 0, 10 * USD, 10_000, price(0.40)), VaultError::SideCapExceeded);

    env.open(&trader, &market, 1, 100 * USD, 10_000, price(0.60)).unwrap();
    let m = env.market_state(&market);
    assert!(m.side_reserved[1] > 0 && m.reserved == m.side_reserved[0] + m.side_reserved[1]);

    env.close(&trader, &yes, price(0.40)).unwrap();
    assert_eq!(env.market_state(&market).side_reserved[0], 0);
    env.open(&trader, &market, 0, 10 * USD, 10_000, price(0.40)).unwrap();
}

#[test]
fn a_zero_side_cap_leaves_only_the_market_cap() {
    let mut env = Env::with_pool(10_000 * USD);
    let market = env.create_market("NO-SIDE-CAP", 3_600);
    let trader = env.user(1_000 * USD);
    env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
    env.open(&trader, &market, 0, 50 * USD, 10_000, price(0.40)).unwrap();
    assert_eq!(env.config_state().side_cap_bps, 0);
}

#[test]
fn a_trader_cannot_close_before_the_minimum_hold_but_liquidation_still_works() {
    let mut env = Env::with_pool(100_000 * USD);
    with_limits(&mut env, 0, 60);
    let market = env.create_market("HOLD", 3_600);
    let trader = env.user(1_000 * USD);

    let p = env.open(&trader, &market, 0, 100 * USD, 10_000, price(0.40)).unwrap();
    assert_vault_err(env.close(&trader, &p, price(0.40)), VaultError::HoldTimeNotMet);
    env.warp(59);
    assert_vault_err(env.close(&trader, &p, price(0.40)), VaultError::HoldTimeNotMet);
    env.warp(1);
    env.close(&trader, &p, price(0.40)).unwrap();

    let risky = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    env.liquidate(&risky, 375_500).unwrap();
    assert!(!env.exists(&risky), "liquidation is not held back by the minimum hold");
}

#[test]
fn limits_are_validated() {
    let mut env = Env::with_pool(10_000 * USD);
    let admin = env.admin.insecure_clone();
    let mut params = default_params(env.operator.pubkey());
    params.side_cap_bps = params.market_cap_bps + 1;
    let ix = env.ix_set_config(&admin.pubkey(), params);
    assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::InvalidConfig);
    let mut params = default_params(env.operator.pubkey());
    params.min_hold_secs = 3_601;
    let ix = env.ix_set_config(&admin.pubkey(), params);
    assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::InvalidConfig);
    with_limits(&mut env, 500, 3_600);
    let c = env.config_state();
    assert_eq!((c.side_cap_bps, c.min_hold_secs), (500, 3_600));
}
