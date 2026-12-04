
use solana_keypair::Keypair;
use solana_signer::Signer;
use vault::{error::VaultError, SourcePhase};

use crate::common::*;

#[test]
fn liquidates_exactly_at_the_boundary() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("LIQ-BOUNDARY", 3_600);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();

    assert_vault_err(env.liquidate(&p, 375_501), VaultError::NotLiquidatable);
    assert_vault_err(env.liquidate(&p, price(0.40)), VaultError::NotLiquidatable);
    env.liquidate(&p, 375_500).unwrap();

    assert!(!env.exists(&p), "position account is closed");
    assert_eq!(env.usdc(&trader.pubkey()), 0, "trader loses all remaining margin");
    let pool = env.pool_state();
    assert_eq!(pool.lp_assets, 100_000 * USD + 100 * USD, "pool gets the fee and the margin");
    assert_eq!((pool.reserved, pool.total_margin, pool.open_positions), (0, 0, 0));
    let m = env.market_state(&market);
    assert_eq!((m.reserved, m.open_interest, m.open_positions), (0, 0, 0));
}

#[test]
fn only_the_operator_sets_the_prices_a_liquidation_uses() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("LIQ-AUTH", 3_600);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    let rando = Keypair::new();
    env.svm.airdrop(&rando.pubkey(), LAMPORTS).unwrap();
    let marks = [price(0.10), price(0.90)];
    let ix = env.ix_push_snapshot(&rando.pubkey(), &market, marks, marks, env.now(), SourcePhase::Open);
    assert_vault_err(env.send(&[ix], &rando, &[]), VaultError::Unauthorized);
    let ix = env.ix_liquidate(&rando.pubkey(), &p);
    assert!(env.send(&[ix], &rando, &[]).is_err(), "no operator snapshot yet, so nothing to liquidate against");
    env.push_snapshot(&market, marks, marks, env.now(), SourcePhase::Open).unwrap();
    let ix = env.ix_liquidate(&rando.pubkey(), &p);
    env.send(&[ix], &rando, &[]).unwrap();
    assert!(!env.exists(&p));
}

#[test]
fn holding_fee_counts_towards_liquidation() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("LIQ-FEE", 30 * 86_400);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();

    assert_vault_err(env.liquidate(&p, price(0.376)), VaultError::NotLiquidatable);
    env.warp(2 * 86_400);
    env.liquidate(&p, price(0.376)).unwrap();
}

#[test]
fn gap_down_loss_is_capped_at_margin() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("LIQ-GAP", 3_600);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    env.liquidate(&p, price(0.10)).unwrap();
    assert_eq!(env.pool_state().lp_assets, 100_100 * USD);
}

#[test]
fn liquidation_needs_an_open_market_and_a_fresh_price() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("LIQ-STATE", 3_600);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();

    let operator = env.operator.insecure_clone();
    let snap = env.ix_snapshot_at(&market, 0, price(0.10), env.now() - 31);
    let ix = env.ix_liquidate(&operator.pubkey(), &p);
    assert_vault_err(env.send(&[snap, ix], &operator, &[]), VaultError::StalePrice);

    env.close_market(&market).unwrap();
    assert_vault_err(env.liquidate(&p, price(0.10)), VaultError::MarketClosed);
}
