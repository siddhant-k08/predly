use solana_signer::Signer;
use vault::{error::VaultError, Config};

use crate::common::*;

const NEW_CONFIG_BYTES: usize = 14;
const MARKET_BYTES_FIRST: usize = 209;
const MARKET_BYTES_B074F97: usize = 225;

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
fn a_market_created_before_the_upgrade_is_refused_until_anyone_upgrades_it_then_trades() {
    let current = 8 + <vault::Market as anchor_lang::Space>::INIT_SPACE;
    for old_len in [MARKET_BYTES_FIRST, MARKET_BYTES_B074F97] {
        let mut env = Env::with_pool(100_000 * USD);
        let id = "KXBTCMAXMON-BTC-26DEC31-6750000";
        let market = env.create_market(id, 7_200);
        let acc = env.svm.get_account(&market).unwrap();
        assert!(acc.data[old_len..].iter().all(|b| *b == 0), "a new market's bytes past the old size are unused");
        shrink(&mut env, &market, current - old_len);
        let trader = env.user(1_000 * USD);
        let res = env.open(&trader, &market, 1, 100 * USD, 20_000, price(0.40));
        assert_custom_err(res.map(|_| Default::default()), 3003);

        let stranger = env.user(0);
        env.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
        let ix = env.ix_upgrade_market(&stranger.pubkey(), &market);
        env.send(&[ix], &stranger, &[]).unwrap();
        let acc = env.svm.get_account(&market).unwrap();
        assert_eq!(acc.data.len(), current);
        assert!(acc.lamports >= env.svm.minimum_balance_for_rent_exemption(current));
        let m = env.market_state(&market);
        assert_eq!((m.source_id.as_str(), m.risk_tier, m.insurance_drawn, m.frozen_borrow_index, m.resolved_borrow_index), (id, 0, 0, 0, 0));
        let ix = env.ix_upgrade_market(&stranger.pubkey(), &market);
        assert_vault_err(env.send(&[ix], &stranger, &[]), VaultError::AccountUpToDate);

        let p = env.open(&trader, &market, 1, 100 * USD, 20_000, price(0.40)).unwrap();
        assert!(env.market_state(&market).side_reserved[1] > 0);
        env.close(&trader, &p, price(0.40)).unwrap();
        assert_eq!(env.market_state(&market).side_reserved, [0, 0]);
    }
}
