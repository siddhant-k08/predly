
use anchor_lang::prelude::Pubkey;
use solana_keypair::Keypair;
use solana_signer::Signer;
use vault::{error::VaultError, math, MarketStatus, SourcePhase, PRICE_SCALE};

use crate::common::*;

fn setup() -> (Env, Pubkey, Keypair, Pubkey) {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market_reduce_only("PHASES", 3_600, 300);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.50)).unwrap();
    (env, market, trader, p)
}

#[test]
fn reduce_only_stops_new_positions_but_not_closes() {
    let (mut env, market, trader, p) = setup();
    assert_eq!(env.market_state(&market).phase(env.now()), MarketStatus::Active);
    env.warp(3_600 - 300);
    let m = env.market_state(&market);
    assert_eq!(m.status, MarketStatus::Active, "stored phase is unchanged");
    assert_eq!(m.phase(env.now()), MarketStatus::ReduceOnly);
    let res = env.open(&trader, &market, 0, 10 * USD, 10_000, price(0.50));
    assert_vault_err(res.map(|_| Default::default()), VaultError::MarketClosed);
    let ix = env.ix_add_margin(&trader.pubkey(), &p, USD);
    env.send(&[ix], &trader, &[]).unwrap();
    env.close(&trader, &p, price(0.55)).unwrap();
}

#[test]
fn deleverage_only_in_reduce_only() {
    let (mut env, _market, _trader, p) = setup();
    assert_vault_err(env.deleverage(&p, price(0.55)), VaultError::NotReduceOnly);
    env.warp(3_600 - 300);
    env.deleverage(&p, price(0.55)).unwrap();
    assert_vault_err(env.deleverage(&p, price(0.55)), VaultError::AlreadyDeleveraged);
}

#[test]
fn only_the_operator_sets_the_prices_a_cut_uses() {
    let (mut env, market, _trader, p) = setup();
    env.warp(3_600 - 300);
    let rando = env.user(0);
    let marks = [price(0.55), price(0.45)];
    let ix = env.ix_push_snapshot(&rando.pubkey(), &market, marks, marks, env.now(), SourcePhase::Open);
    assert_vault_err(env.send(&[ix], &rando, &[]), VaultError::Unauthorized);
    env.push_snapshot(&market, marks, marks, env.now(), SourcePhase::Open).unwrap();
    let ix = env.ix_deleverage(&rando.pubkey(), &p);
    env.send(&[ix], &rando, &[]).unwrap();
}

#[test]
fn deleverage_cuts_to_1x_and_keeps_the_equity() {
    let (mut env, market, _trader, p) = setup();
    env.warp(3_600 - 300);
    let before = env.position_state(&p);
    let pool_before = env.pool_state();
    let mark = price(0.60);
    let fee = math::holding_fee(before.notional, 5, before.last_fee_ts, env.now()).unwrap();
    let expected = math::deleverage_amounts(before.margin, before.shares, before.entry_price, mark, fee, 1_000, 3_000).unwrap();
    env.deleverage(&p, mark).unwrap();
    let after = env.position_state(&p);

    assert_eq!((after.shares, after.margin), (expected.shares, expected.margin));
    assert!(after.shares < before.shares);
    assert_eq!(after.leverage_bps, 10_000);
    assert!(after.margin as u128 * PRICE_SCALE as u128 >= after.shares as u128 * after.entry_price as u128);
    let m = env.market_state(&market);
    let pool = env.pool_state();
    assert_eq!(m.reserved, after.max_payout);
    assert_eq!(pool.reserved, pool_before.reserved - (before.max_payout - after.max_payout));
    assert_eq!(m.open_interest, after.notional);
    assert_eq!(pool.protocol_fees, pool_before.protocol_fees + expected.to_protocol);
    assert_eq!(env.token_balance(&env.vault), pool_before.lp_assets + pool_before.total_margin + pool_before.protocol_fees);
}

#[test]
fn an_insolvent_position_cannot_be_cut_it_is_liquidated() {
    let (mut env, _market, _trader, p) = setup();
    env.warp(3_600 - 300);
    assert_vault_err(env.deleverage(&p, price(0.24)), VaultError::PositionInsolvent);
    env.liquidate(&p, price(0.24)).unwrap();
}

#[test]
fn after_the_cut_a_loser_loses_only_its_margin_and_a_winner_keeps_its_gain() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market_reduce_only("CUT-SETTLE", 3_600, 300);
    let yes = env.user(1_000 * USD);
    let no = env.user(1_000 * USD);
    let py = env.open(&yes, &market, 0, 100 * USD, 20_000, price(0.50)).unwrap();
    let pn = env.open(&no, &market, 1, 100 * USD, 20_000, price(0.45)).unwrap();
    env.warp(3_600 - 300);
    env.deleverage(&py, price(0.55)).unwrap();
    env.deleverage(&pn, price(0.40)).unwrap();
    let (y, n) = (env.position_state(&py), env.position_state(&pn));
    let (yes_before, no_before) = (env.usdc(&yes.pubkey()), env.usdc(&no.pubkey()));

    env.warp(300);
    env.close_market(&market).unwrap();
    env.resolve(&market, 0, false).unwrap();
    assert_eq!(env.market_state(&market).status, MarketStatus::Settling);
    let relayer = env.user(0);
    env.settle(&relayer, &py).unwrap();
    env.settle(&relayer, &pn).unwrap();

    let m = env.market_state(&market);
    assert!(n.margin as i128 + math::pnl(n.shares, n.entry_price, 0).unwrap() >= 0, "no shortfall");
    let fee_n = math::holding_fee(n.notional, 5, n.last_fee_ts, m.resolved_ts).unwrap();
    let lost = math::close_amounts(n.margin, n.shares, n.entry_price, 0, fee_n, 1_000, 3_000).unwrap();
    assert_eq!(env.usdc(&no.pubkey()) - no_before, lost.to_trader);
    let fee = math::holding_fee(y.notional, 5, y.last_fee_ts, m.resolved_ts).unwrap();
    let c = math::close_amounts(y.margin, y.shares, y.entry_price, PRICE_SCALE, fee, 1_000, 3_000).unwrap();
    assert_eq!(env.usdc(&yes.pubkey()) - yes_before, c.to_trader);
    assert_eq!(m.status, MarketStatus::Settled);
    let pool = env.pool_state();
    assert_eq!((pool.reserved, pool.total_margin, pool.open_positions), (0, 0, 0));
}

#[test]
fn resolving_a_market_with_no_positions_settles_it_at_once() {
    let mut env = Env::with_pool(10_000 * USD);
    let market = env.create_market_reduce_only("EMPTY", 600, 60);
    env.warp(600);
    env.resolve(&market, 1, false).unwrap();
    let m = env.market_state(&market);
    assert_eq!(m.status, MarketStatus::Settled);
    assert_eq!(m.settle_deadline, m.resolved_ts + 3_600);
}

#[test]
fn reduce_only_time_must_be_inside_the_market_life() {
    let mut env = Env::with_pool(10_000 * USD);
    let operator = env.operator.insecure_clone();
    let now = env.now();
    let after_close = env.ix_create_market_at(&operator.pubkey(), "RO-1", now + 100, now + 200);
    assert_vault_err(env.send(&[after_close], &operator, &[]), VaultError::InvalidReduceOnlyTime);
    let in_past = env.ix_create_market_at(&operator.pubkey(), "RO-2", now + 100, now);
    assert_vault_err(env.send(&[in_past], &operator, &[]), VaultError::InvalidReduceOnlyTime);
}

#[test]
fn closed_market_cannot_be_deleveraged() {
    let (mut env, market, _trader, p) = setup();
    env.warp(3_600 - 300);
    env.close_market(&market).unwrap();
    assert_vault_err(env.deleverage(&p, price(0.55)), VaultError::NotReduceOnly);
}

#[test]
fn an_over_collateralised_loser_keeps_the_margin_beyond_its_loss() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("TOPPED", 3_600);
    let trader = env.user(1_000 * USD);
    let leveraged = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 10_000, price(0.50)).unwrap();
    let q = env.open(&leveraged, &market, 0, 100 * USD, 20_000, price(0.50)).unwrap();
    let ix = env.ix_add_margin(&trader.pubkey(), &p, 50 * USD);
    env.send(&[ix], &trader, &[]).unwrap();
    let pos = env.position_state(&p);
    let (t0, l0) = (env.usdc(&trader.pubkey()), env.usdc(&leveraged.pubkey()));
    env.warp(3_600);
    env.resolve(&market, 1, false).unwrap();
    let relayer = env.user(0);
    env.settle(&relayer, &p).unwrap();
    env.settle(&relayer, &q).unwrap();
    let fee = math::holding_fee(pos.notional, 5, pos.last_fee_ts, env.market_state(&market).resolved_ts).unwrap();
    let expected = math::close_amounts(pos.margin, pos.shares, pos.entry_price, 0, fee, 1_000, 3_000).unwrap();
    assert!(expected.to_trader > 49 * USD, "the top-up beyond the loss comes back");
    assert_eq!(env.usdc(&trader.pubkey()) - t0, expected.to_trader);
    assert_eq!(env.usdc(&leveraged.pubkey()) - l0, 0);
}
