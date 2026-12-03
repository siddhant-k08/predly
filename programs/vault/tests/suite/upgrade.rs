use solana_signer::Signer;
use vault::{error::VaultError, Config};

use crate::common::*;

const NEW_CONFIG_BYTES: usize = 14;
const NEW_MARKET_BYTES: usize = 16;

fn shrink(env: &mut Env, addr: &anchor_lang::prelude::Pubkey, by: usize) {
    let mut acc = env.svm.get_account(addr).unwrap();
    let len = acc.data.len() - by;
    acc.data.truncate(len);
    acc.lamports = env.svm.minimum_balance_for_rent_exemption(len);
    env.svm.set_account(*addr, acc).unwrap();
}

#[test]
fn a_config_in_the_old_layout_is_unreadable_until_resized_then_keeps_every_value() {
    let mut env = Env::with_pool(100_000 * USD);
    let before = env.config_state();
    let market = env.create_market("UPGRADE", 7_200);
    let trader = env.user(1_000 * USD);
    let config = env.config;
    shrink(&mut env, &config, NEW_CONFIG_BYTES);

    let res = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40));
    assert_custom_err(res.map(|_| Default::default()), 3003);

    let admin = env.admin.insecure_clone();
    let ix = env.ix_resize_config(&admin.pubkey());
    env.send(&[ix], &admin, &[]).unwrap();
    let acc = env.svm.get_account(&env.config).unwrap();
    assert_eq!(acc.data.len(), 8 + <Config as anchor_lang::Space>::INIT_SPACE);
    assert!(acc.lamports >= env.svm.minimum_balance_for_rent_exemption(acc.data.len()));
    let after = env.config_state();
    assert_eq!((after.side_cap_bps, after.min_hold_secs), (0, 0), "the new limits start off");
    assert_eq!(
        (after.admin, after.operator, after.price_signer, after.max_leverage_bps, after.market_cap_bps, after.faucet_daily_limit),
        (before.admin, before.operator, before.price_signer, before.max_leverage_bps, before.market_cap_bps, before.faucet_daily_limit),
    );
    env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
}

#[test]
fn only_the_admin_resizes_and_a_current_config_is_left_alone() {
    let mut env = Env::with_pool(100_000 * USD);
    let admin = env.admin.insecure_clone();
    let ix = env.ix_resize_config(&admin.pubkey());
    assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::ConfigUpToDate);
    let config = env.config;
    shrink(&mut env, &config, NEW_CONFIG_BYTES);
    let stranger = env.user(0);
    env.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    let ix = env.ix_resize_config(&stranger.pubkey());
    assert_vault_err(env.send(&[ix], &stranger, &[]), VaultError::Unauthorized);
    let ix = env.ix_resize_config(&admin.pubkey());
    env.send(&[ix], &admin, &[]).unwrap();
}

#[test]
fn a_market_created_before_the_upgrade_still_trades() {
    let mut env = Env::with_pool(100_000 * USD);
    let id = "KXBTCMINMON-BTC-26DEC31-4750000-ABCDEFGHIJKLM";
    assert!(id.len() <= 48);
    let market = env.create_market(id, 7_200);
    let acc = env.svm.get_account(&market).unwrap();
    assert!(acc.data[acc.data.len() - NEW_MARKET_BYTES..].iter().all(|b| *b == 0), "the tail is unused space");
    shrink(&mut env, &market, NEW_MARKET_BYTES);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 1, 100 * USD, 20_000, price(0.40)).unwrap();
    assert!(env.market_state(&market).side_reserved[1] > 0);
    env.close(&trader, &p, price(0.40)).unwrap();
    assert_eq!(env.market_state(&market).side_reserved, [0, 0]);
}
