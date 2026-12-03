
use solana_keypair::Keypair;
use solana_signer::Signer;
use vault::{error::VaultError, MarketStatus, SourcePhase, PRICE_SCALE};

use crate::common::*;

const NO_ACCOUNT: u32 = 3012;

#[test]
fn a_liquidation_needs_a_snapshot_and_a_fresh_one() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("SNAP-LIQ", 3_600);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    let operator = env.operator.insecure_clone();

    let ix = env.ix_liquidate(&operator.pubkey(), &p);
    assert_custom_err(env.send(&[ix], &operator, &[]), NO_ACCOUNT);

    env.push_snapshot(&market, [price(0.31), price(0.69)], [price(0.31), price(0.69)], env.now(), SourcePhase::Open)
        .unwrap();
    env.warp(31);
    let ix = env.ix_liquidate(&operator.pubkey(), &p);
    assert_vault_err(env.send(&[ix], &operator, &[]), VaultError::StalePrice);

    env.push_snapshot(&market, [price(0.31), price(0.69)], [price(0.31), price(0.69)], env.now(), SourcePhase::Open)
        .unwrap();
    let ix = env.ix_liquidate(&operator.pubkey(), &p);
    env.send(&[ix], &operator, &[]).unwrap();
    assert!(!env.exists(&p));
}

#[test]
fn the_cut_to_1x_needs_a_snapshot_and_a_fresh_one() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market_reduce_only("SNAP-CUT", 3_600, 300);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.45)).unwrap();
    env.warp(3_600 - 300);
    let operator = env.operator.insecure_clone();

    let ix = env.ix_deleverage(&operator.pubkey(), &p);
    assert_custom_err(env.send(&[ix], &operator, &[]), NO_ACCOUNT);

    let book = env.now() - 31;
    env.push_snapshot(&market, [price(0.55), price(0.45)], [price(0.55), price(0.45)], book, SourcePhase::Open)
        .unwrap();
    let ix = env.ix_deleverage(&operator.pubkey(), &p);
    assert_vault_err(env.send(&[ix], &operator, &[]), VaultError::StalePrice);

    env.push_snapshot(&market, [price(0.55), price(0.45)], [price(0.55), price(0.45)], env.now(), SourcePhase::Open)
        .unwrap();
    let ix = env.ix_deleverage(&operator.pubkey(), &p);
    env.send(&[ix], &operator, &[]).unwrap();
    assert_eq!(env.position_state(&p).leverage_bps, 10_000, "cut to 1x at the snapshot's 55c");
}

#[test]
fn a_liquidation_uses_the_mark_of_the_positions_outcome() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("SNAP-SIDE", 3_600);
    let trader = env.user(200 * USD);
    let yes = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    let no = env.open(&trader, &market, 1, 100 * USD, 40_000, price(0.60)).unwrap();
    let operator = env.operator.insecure_clone();
    env.push_snapshot(&market, [price(0.31), price(0.69)], [price(0.31), price(0.69)], env.now(), SourcePhase::Open)
        .unwrap();
    let ix = env.ix_liquidate(&operator.pubkey(), &no);
    assert_vault_err(env.send(&[ix], &operator, &[]), VaultError::NotLiquidatable);
    let ix = env.ix_liquidate(&operator.pubkey(), &yes);
    env.send(&[ix], &operator, &[]).unwrap();
    assert!(!env.exists(&yes) && env.exists(&no));
}

#[test]
fn snapshots_come_from_the_operator_in_order_and_anyone_can_read_them() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("SNAP-PUSH", 3_600);
    let now = env.now();
    let mark = [price(0.42), price(0.55)];
    let index = [price(0.43), price(0.56)];

    let rando = Keypair::new();
    env.svm.airdrop(&rando.pubkey(), LAMPORTS).unwrap();
    let ix = env.ix_push_snapshot(&rando.pubkey(), &market, mark, index, now, SourcePhase::Open);
    assert_vault_err(env.send(&[ix], &rando, &[]), VaultError::Unauthorized);

    let res = env.push_snapshot(&market, [PRICE_SCALE + 1, 0], index, now, SourcePhase::Open);
    assert_vault_err(res, VaultError::InvalidPrice);
    let res = env.push_snapshot(&market, mark, index, now + 61, SourcePhase::Open);
    assert_vault_err(res, VaultError::StalePrice);

    env.push_snapshot(&market, mark, index, now - 5, SourcePhase::Open).unwrap();
    let s = env.market_risk_state(&market);
    assert_eq!((s.market, s.mark, s.index, s.price_ts, s.phase, s.pushed_ts), (market, mark, index, now - 5, SourcePhase::Open, now));

    let res = env.push_snapshot(&market, mark, index, now - 6, SourcePhase::Open);
    assert_vault_err(res, VaultError::SnapshotOutOfOrder);
    env.push_snapshot(&market, mark, index, now - 5, SourcePhase::Closed).unwrap();
    assert_eq!(env.market_risk_state(&market).phase, SourcePhase::Closed);
}

#[test]
fn the_result_comes_from_the_snapshot_and_cannot_change() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("SNAP-RESULT", 3_600);
    let trader = env.user(100 * USD);
    env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.50)).unwrap();
    env.warp(3_600);
    let operator = env.operator.insecure_clone();

    let ix = env.ix_resolve_market(&operator.pubkey(), &market);
    assert_custom_err(env.send(&[ix], &operator, &[]), NO_ACCOUNT);
    env.push_snapshot(&market, [price(0.97), price(0.02)], [price(0.97), price(0.02)], env.now(), SourcePhase::Closed)
        .unwrap();
    let ix = env.ix_resolve_market(&operator.pubkey(), &market);
    assert_vault_err(env.send(&[ix], &operator, &[]), VaultError::SourceNotFinal);

    env.push_snapshot(&market, [0, PRICE_SCALE], [0, PRICE_SCALE], env.now(), SourcePhase::ResolvedNo)
        .unwrap();
    let ix = env.ix_resolve_market(&operator.pubkey(), &market);
    env.send(&[ix], &operator, &[]).unwrap();
    let m = env.market_state(&market);
    assert_eq!((m.status, m.winning_outcome), (MarketStatus::Settling, 1));

    let res = env.push_snapshot(&market, [PRICE_SCALE, 0], [PRICE_SCALE, 0], env.now(), SourcePhase::ResolvedYes);
    assert_vault_err(res, VaultError::SnapshotFinal);
    let res = env.push_snapshot(&market, [price(0.50), price(0.50)], [price(0.50), price(0.50)], env.now(), SourcePhase::Open);
    assert_vault_err(res, VaultError::SnapshotFinal);
}
