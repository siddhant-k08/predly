use solana_signer::Signer;
use vault::{error::VaultError, math, LP_PRICE_SCALE, QUOTE_LP_DEPOSIT, QUOTE_LP_WITHDRAW, VIRTUAL_LP_ASSETS, VIRTUAL_LP_SHARES};

use crate::common::*;

fn fair_price(env: &Env) -> u64 {
    math::mul_div_floor(env.pool_state().lp_assets + VIRTUAL_LP_ASSETS, LP_PRICE_SCALE, env.lp_supply() + VIRTUAL_LP_SHARES).unwrap()
}

fn band(env: &Env) -> (u64, u64) {
    let pool = env.pool_state();
    math::lp_price_band(pool.lp_assets, pool.reserved, pool.total_margin, env.lp_supply()).unwrap()
}

fn winning_trade(env: &mut Env) -> (solana_keypair::Keypair, anchor_lang::prelude::Pubkey) {
    let market = env.create_market("NAV", 3_600);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    (trader, p)
}

#[test]
fn a_deposit_just_before_a_known_loss_neither_gains_nor_loses() {
    let mut control = Env::with_pool(100_000 * USD);
    let (trader, p) = winning_trade(&mut control);
    control.close(&trader, &p, price(0.60)).unwrap();
    let after_loss = fair_price(&control);
    assert!(after_loss < LP_PRICE_SCALE, "the trader's win is a loss for the pool: {after_loss}");

    let mut env = Env::with_pool(100_000 * USD);
    let (trader, p) = winning_trade(&mut env);
    assert!(fair_price(&env) > after_loss, "before the close, the book price still ignores the loss");
    let lp = env.user(1_000 * USD);
    let q = env.lp_quote(&lp.pubkey(), QUOTE_LP_DEPOSIT, 1_000 * USD, after_loss, env.now());
    let ixs = env.ixs_lp_deposit_at(&lp.pubkey(), 1_000 * USD, 0, Some(q));
    env.send(&ixs, &lp, &[]).unwrap();

    env.close(&trader, &p, price(0.60)).unwrap();
    let shares = env.lp_shares(&lp.pubkey());
    env.lp_withdraw(&lp, shares).unwrap();
    let back = env.usdc(&lp.pubkey());
    assert!(back <= 1_000 * USD && back + 2 >= 1_000 * USD, "got back {back}, deposited {}", 1_000 * USD);
}

#[test]
fn a_deposit_or_withdrawal_fails_rather_than_paying_out_less_than_its_signed_minimum() {
    let mut env = Env::with_pool(100_000 * USD);
    let lp = env.user(1_000 * USD);
    let p = fair_price(&env);
    let expected = math::lp_shares_at_price(500 * USD, p).unwrap();
    let q = env.lp_quote(&lp.pubkey(), QUOTE_LP_DEPOSIT, 500 * USD, p, env.now());
    let ixs = env.ixs_lp_deposit_at(&lp.pubkey(), 500 * USD, expected + 1, Some(q.clone()));
    assert_vault_err(env.send(&ixs, &lp, &[]), VaultError::LpBelowMinimum);
    let ixs = env.ixs_lp_deposit_at(&lp.pubkey(), 500 * USD, expected, Some(q));
    env.send(&ixs, &lp, &[]).unwrap();
    assert_eq!(env.lp_shares(&lp.pubkey()), expected);

    let p = fair_price(&env);
    let usdc = math::lp_usdc_at_price(expected, p).unwrap();
    let q = env.lp_quote(&lp.pubkey(), QUOTE_LP_WITHDRAW, expected, p, env.now());
    let ixs = env.ixs_lp_withdraw_at(&lp.pubkey(), expected, usdc + 1, Some(q.clone()));
    assert_vault_err(env.send(&ixs, &lp, &[]), VaultError::LpBelowMinimum);
    let ixs = env.ixs_lp_withdraw_at(&lp.pubkey(), expected, usdc, Some(q));
    env.send(&ixs, &lp, &[]).unwrap();
    assert_eq!(env.usdc(&lp.pubkey()), 500 * USD + usdc);
}

#[test]
fn a_signed_price_outside_the_pools_band_is_refused() {
    let mut env = Env::with_pool(100_000 * USD);
    let _ = winning_trade(&mut env);
    let (low, high) = band(&env);
    assert!(low < fair_price(&env) && fair_price(&env) < high);
    let lp = env.user(1_000 * USD);
    for bad in [high + 1, low - 1] {
        let q = env.lp_quote(&lp.pubkey(), QUOTE_LP_DEPOSIT, 100 * USD, bad, env.now());
        let ixs = env.ixs_lp_deposit_at(&lp.pubkey(), 100 * USD, 0, Some(q));
        assert_vault_err(env.send(&ixs, &lp, &[]), VaultError::LpPriceOutOfBand);
    }
    for top in [true, false] {
        let (low, high) = band(&env);
        let edge = if top { high } else { low };
        let q = env.lp_quote(&lp.pubkey(), QUOTE_LP_DEPOSIT, 100 * USD, edge, env.now());
        let ixs = env.ixs_lp_deposit_at(&lp.pubkey(), 100 * USD, 0, Some(q));
        env.send(&ixs, &lp, &[]).unwrap();
    }
}

#[test]
fn a_share_price_quote_is_bound_to_its_owner_action_size_and_time() {
    let mut env = Env::with_pool(100_000 * USD);
    let lp = env.user(1_000 * USD);
    let other = env.user(1_000 * USD);
    let p = fair_price(&env);
    let now = env.now();
    let cases = [
        (env.lp_quote(&lp.pubkey(), QUOTE_LP_DEPOSIT, 200 * USD, p, now), VaultError::QuoteMismatch),
        (env.lp_quote(&lp.pubkey(), QUOTE_LP_WITHDRAW, 100 * USD, p, now), VaultError::QuoteMismatch),
        (env.lp_quote(&other.pubkey(), QUOTE_LP_DEPOSIT, 100 * USD, p, now), VaultError::QuoteMismatch),
        (env.lp_quote(&lp.pubkey(), QUOTE_LP_DEPOSIT, 100 * USD, p, now - 31), VaultError::StalePrice),
    ];
    for (q, err) in cases {
        let ixs = env.ixs_lp_deposit_at(&lp.pubkey(), 100 * USD, 0, Some(q));
        assert_vault_err(env.send(&ixs, &lp, &[]), err);
    }
    let q = env.lp_quote(&lp.pubkey(), QUOTE_LP_DEPOSIT, 100 * USD, p, now);
    env.warp(QUOTE_TTL + 1);
    let ixs = env.ixs_lp_deposit_at(&lp.pubkey(), 100 * USD, 0, Some(q));
    assert_vault_err(env.send(&ixs, &lp, &[]), VaultError::QuoteExpired);
}

#[test]
fn without_a_signed_price_deposits_pay_the_top_of_the_band_and_withdrawals_get_the_bottom() {
    let mut env = Env::with_pool(100_000 * USD);
    let _ = winning_trade(&mut env);
    let (low, high) = band(&env);
    let lp = env.user(1_000 * USD);
    let ixs = env.ixs_lp_deposit_at(&lp.pubkey(), 300 * USD, 0, None);
    env.send(&ixs, &lp, &[]).unwrap();
    let shares = env.lp_shares(&lp.pubkey());
    assert_eq!(shares, math::lp_shares_at_price(300 * USD, high).unwrap());

    let (low_now, _) = band(&env);
    let ixs = env.ixs_lp_withdraw_at(&lp.pubkey(), shares, 0, None);
    env.send(&ixs, &lp, &[]).unwrap();
    assert_eq!(env.usdc(&lp.pubkey()), 700 * USD + math::lp_usdc_at_price(shares, low_now).unwrap());
    assert!(low_now >= low);
    assert!(env.usdc(&lp.pubkey()) < 1_000 * USD, "the fallback never favours the person moving");
}
