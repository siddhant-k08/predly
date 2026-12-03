use anchor_lang::prelude::Pubkey;
use solana_keypair::Keypair;
use solana_signer::Signer;
use vault::{error::VaultError, math, MarketStatus, SourcePhase};

use crate::common::*;

const DAY: i64 = 86_400;
const GONE: u32 = 3012;

struct Book {
    env: Env,
    market: Pubkey,
    alice: Keypair,
    bob: Keypair,
    carol: Keypair,
    yes4: Pubkey,
    no4: Pubkey,
    yes1: Pubkey,
}

fn book(id: &str) -> Book {
    let mut env = Env::with_pool_and(1_000_000 * USD, insurance_params);
    let market = env.create_market_reduce_only(id, 2 * DAY, DAY);
    let (alice, bob, carol) = (env.user(100 * USD), env.user(100 * USD), env.user(100 * USD));
    let yes4 = env.open(&alice, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    let no4 = env.open(&bob, &market, 1, 100 * USD, 40_000, price(0.60)).unwrap();
    let yes1 = env.open(&carol, &market, 0, 100 * USD, 10_000, price(0.40)).unwrap();
    assert_eq!(env.market_state(&market).at_risk_positions, 2, "the two 4x positions, not the 1x one");
    Book { env, market, alice, bob, carol, yes4, no4, yes1 }
}

#[test]
fn an_earlier_close_brings_reduce_only_forward_and_positions_are_cut_while_prices_are_live() {
    let Book { mut env, market, alice, bob, carol, yes4, no4, yes1 } = book("CLOSE-EARLY");
    let reduce_only = env.market_state(&market).reduce_only_ts;

    let rando = env.user(0);
    let ix = env.ix_move_reduce_only(&rando.pubkey(), &market, env.now());
    assert_vault_err(env.send(&[ix], &rando, &[]), VaultError::Unauthorized);
    assert_vault_err(env.move_reduce_only(&market, reduce_only + 60), VaultError::ReduceOnlyNotEarlier);

    env.move_reduce_only(&market, env.now() - 60).unwrap();
    assert_eq!(env.market_state(&market).reduce_only_ts, env.now());
    assert_eq!(env.market_state(&market).phase(env.now()), MarketStatus::ReduceOnly);
    let late = env.user(100 * USD);
    let res = env.open(&late, &market, 0, 10 * USD, 10_000, price(0.40));
    assert_vault_err(res.map(|_| Default::default()), VaultError::MarketClosed);

    env.deleverage(&yes4, price(0.45)).unwrap();
    env.deleverage(&no4, price(0.55)).unwrap();
    assert_eq!(env.market_state(&market).at_risk_positions, 0);

    env.freeze_closing(&market, [price(0.45), price(0.55)]).unwrap();
    env.close_market(&market).unwrap();
    env.resolve(&market, 0, false).unwrap();
    for (p, who) in [(yes4, &alice), (no4, &bob), (yes1, &carol)] {
        assert!(!env.position_state(&p).needs_closing().unwrap(), "every position at 1x before the result");
        env.settle(who, &p).unwrap();
    }
    assert_eq!(env.market_state(&market).status, MarketStatus::Settled);
}

#[test]
fn with_the_liquidator_offline_anyone_processes_after_ten_minutes_and_the_market_settles() {
    let Book { mut env, market, alice, carol, yes4, no4, yes1, .. } = book("CLOSE-OFFLINE");
    env.warp(DAY);
    env.freeze_closing(&market, [price(0.60), price(0.40)]).unwrap();
    let frozen = env.market_state(&market);
    assert_eq!((frozen.closing_mark, frozen.closing_frozen_at), ([price(0.60), price(0.40)], env.now()));

    let rando = env.user(0);
    assert_vault_err(env.process_closing(&rando, &yes4), VaultError::ClosingWindowOpen);
    env.warp(599);
    assert_vault_err(env.process_closing(&rando, &yes4), VaultError::ClosingWindowOpen);
    env.warp(1);
    env.process_closing(&rando, &yes4).unwrap();
    env.process_closing(&rando, &no4).unwrap();
    assert_eq!(env.market_state(&market).at_risk_positions, 0);
    assert_eq!(env.usdc(&rando.pubkey()), 0, "the processor is paid nothing");

    env.warp(DAY);
    env.close_market(&market).unwrap();
    env.resolve(&market, 0, false).unwrap();
    env.settle(&rando, &yes4).unwrap();
    env.settle(&rando, &yes1).unwrap();
    assert_eq!(env.market_state(&market).status, MarketStatus::Settled);
    assert!(env.usdc(&alice.pubkey()) > 0 && env.usdc(&carol.pubkey()) > 100 * USD);
}

#[test]
fn a_solvent_a_fully_paid_and_an_insolvent_position_each_reach_their_outcome() {
    let Book { mut env, market, bob, yes4, no4, yes1, .. } = book("CLOSE-KINDS");
    env.warp(DAY);
    env.freeze_closing(&market, [price(0.60), price(0.40)]).unwrap();
    let operator = env.operator.insecure_clone();
    let frozen_at = env.market_state(&market).closing_frozen_at;

    let p = env.position_state(&yes4);
    let fee = math::holding_fee(p.notional, 5, p.last_fee_ts, frozen_at).unwrap();
    let d = math::deleverage_amounts(p.margin, p.shares, p.entry_price, price(0.60), fee, 1_000, 3_000).unwrap();
    env.process_closing(&operator, &yes4).unwrap();
    let cut = env.position_state(&yes4);
    assert_eq!((cut.shares, cut.margin, cut.leverage_bps), (d.shares, d.margin, 10_000));
    assert!(!cut.needs_closing().unwrap());

    assert_vault_err(env.process_closing(&operator, &yes1), VaultError::NotAtRisk);

    let q = env.position_state(&no4);
    let c = math::close_amounts(q.margin, q.shares, q.entry_price, price(0.40), 0, 1_000, 3_000).unwrap();
    let unpaid = math::unpaid_loss(q.margin, q.open_fee, q.holding_fee_paid, c.pnl).unwrap();
    assert!(c.to_trader == 0 && unpaid > 0);
    let (pool_before, bob_before) = (env.pool_state(), env.usdc(&bob.pubkey()));
    env.process_closing(&operator, &no4).unwrap();
    assert!(!env.exists(&no4));
    let pool = env.pool_state();
    let drawn = unpaid.min(pool_before.insurance);
    assert_eq!(pool.insurance, pool_before.insurance - drawn);
    assert_eq!(pool.lp_assets, pool_before.lp_assets + q.margin + drawn);
    assert_eq!(env.usdc(&bob.pubkey()), bob_before);
    assert_eq!(env.market_state(&market).at_risk_positions, 0);
}

#[test]
fn a_repeated_cut_and_two_competing_callers_process_a_position_once() {
    let Book { mut env, market, yes4, no4, .. } = book("CLOSE-RACE");
    env.warp(DAY);
    env.freeze_closing(&market, [price(0.60), price(0.40)]).unwrap();
    let operator = env.operator.insecure_clone();
    let rando = env.user(0);

    env.process_closing(&operator, &yes4).unwrap();
    let snapshot = |env: &Env| (env.pool_state(), env.token_balance(&env.vault), env.market_state(&market).at_risk_positions, env.position_state(&yes4).shares);
    let before = snapshot(&env);
    assert_vault_err(env.process_closing(&operator, &yes4), VaultError::NotAtRisk);
    let after = snapshot(&env);
    assert_eq!((format!("{:?}", before.0), before.1, before.2, before.3), (format!("{:?}", after.0), after.1, after.2, after.3));

    env.warp(600);
    let theirs = env.ix_process_closing(&rando.pubkey(), &no4);
    env.process_closing(&operator, &no4).unwrap();
    let (pool, vault, count) = (env.pool_state(), env.token_balance(&env.vault), env.market_state(&market).at_risk_positions);
    assert_custom_err(env.send(&[theirs], &rando, &[]), GONE);
    assert_eq!(
        (format!("{:?}", env.pool_state()), env.token_balance(&env.vault), env.market_state(&market).at_risk_positions),
        (format!("{pool:?}"), vault, count)
    );
    assert_eq!(count, 0);
}

#[test]
fn settlement_waits_for_positions_at_risk_once_a_closing_snapshot_is_frozen() {
    let Book { mut env, market, alice, yes4, .. } = book("CLOSE-GATE");
    env.warp(DAY);
    env.freeze_closing(&market, [price(0.60), price(0.40)]).unwrap();
    env.warp(DAY);
    env.close_market(&market).unwrap();
    env.resolve(&market, 0, false).unwrap();
    assert_eq!(env.market_state(&market).status, MarketStatus::Settling);
    assert_vault_err(env.settle(&alice, &yes4), VaultError::NeedsClosingProcessing);
    let operator = env.operator.insecure_clone();
    env.process_closing(&operator, &yes4).unwrap();
    env.settle(&alice, &yes4).unwrap();
}

#[test]
fn without_a_valid_closing_snapshot_the_result_follows_the_documented_fallback() {
    let Book { mut env, market, alice, bob, carol, yes4, no4, yes1 } = book("CLOSE-FALLBACK");
    let operator = env.operator.insecure_clone();
    let push = |env: &mut Env, mark: [u64; 2], ts: i64, phase: SourcePhase| env.push_snapshot(&market, mark, mark, ts, phase).unwrap();

    let t = env.now();
    push(&mut env, [price(0.60), price(0.40)], t, SourcePhase::Open);
    let freeze = env.ix_freeze_closing(&operator.pubkey(), &market);
    assert_vault_err(env.send(&[freeze.clone()], &operator, &[]), VaultError::MarketStillOpen);
    env.warp(DAY);
    let t = env.now() - 31;
    push(&mut env, [price(0.60), price(0.40)], t, SourcePhase::Open);
    assert_vault_err(env.send(&[freeze.clone()], &operator, &[]), VaultError::StalePrice);
    let t = env.now();
    push(&mut env, [price(0.60), 0], t, SourcePhase::Open);
    assert_vault_err(env.send(&[freeze.clone()], &operator, &[]), VaultError::InvalidPrice);

    env.warp(DAY);
    let t = env.now();
    push(&mut env, [0, price(1.0)], t, SourcePhase::ResolvedNo);
    assert_vault_err(env.send(&[freeze.clone()], &operator, &[]), VaultError::SnapshotHasResult);
    env.close_market(&market).unwrap();
    env.resolve(&market, 1, false).unwrap();
    assert_vault_err(env.send(&[freeze], &operator, &[]), VaultError::MarketAlreadyResolved);

    let p = env.position_state(&yes4);
    let unpaid = math::unpaid_loss(p.margin, p.open_fee, p.holding_fee_paid, math::pnl(p.shares, p.entry_price, 0).unwrap()).unwrap();
    let pool_before = env.pool_state();
    let drawn = unpaid.min(pool_before.insurance);
    assert!(unpaid == 300 * USD && drawn > 0, "$400 lost on $100 paid; the fund holds its fee shares");
    env.settle(&alice, &yes4).unwrap();
    let pool = env.pool_state();
    assert_eq!(pool.insurance, pool_before.insurance - drawn);
    assert_eq!(pool.lp_assets, pool_before.lp_assets + p.margin + drawn);
    env.settle(&bob, &no4).unwrap();
    env.settle(&carol, &yes1).unwrap();
    let m = env.market_state(&market);
    assert_eq!((m.status, m.at_risk_positions), (MarketStatus::Settled, 0));
}

#[test]
fn a_result_is_never_a_live_price_for_liquidation_or_the_cut() {
    let Book { mut env, market, alice, bob, carol, yes4, no4, yes1 } = book("CLOSE-RESULT-LIVE");
    env.warp(DAY);
    let operator = env.operator.insecure_clone();
    let t = env.now();
    env.push_snapshot(&market, [0, price(1.0)], [0, price(1.0)], t, SourcePhase::ResolvedNo).unwrap();
    let ix = env.ix_liquidate(&operator.pubkey(), &yes4);
    assert_vault_err(env.send(&[ix], &operator, &[]), VaultError::SnapshotHasResult);
    let ix = env.ix_deleverage(&operator.pubkey(), &no4);
    assert_vault_err(env.send(&[ix], &operator, &[]), VaultError::SnapshotHasResult);
    env.close_market(&market).unwrap();
    env.resolve(&market, 1, false).unwrap();
    for (p, who) in [(yes4, &alice), (no4, &bob), (yes1, &carol)] {
        env.settle(who, &p).unwrap();
    }
    assert_eq!(env.market_state(&market).status, MarketStatus::Settled);
}
