use anchor_lang::prelude::Pubkey;
use solana_keypair::Keypair;
use solana_signer::Signer;
use vault::{error::VaultError, math, BorrowCurve, ConfigParams, Pool, Position};

use crate::common::*;

const DAY: i64 = 86_400;
const CURVE: BorrowCurve = BorrowCurve { start_ts: 0, min_bps_per_day: 5, kink_utilization_bps: 6_000, kink_bps_per_day: 25, max_bps_per_day: 400 };
const POOL_NEW_BYTES: usize = 40;
const POSITION_NEW_BYTES: usize = 24;

fn borrow_params(operator: Pubkey) -> ConfigParams {
    ConfigParams { market_cap_bps: 10_000, ..default_params(operator) }
}

fn starting_now(env: &Env) -> BorrowCurve {
    BorrowCurve { start_ts: env.now(), ..CURVE }
}

fn utilization(env: &Env) -> u64 {
    let p = env.pool_state();
    math::utilization_bps(p.reserved, p.lp_assets)
}

fn grow(index: u128, utilization: u64, secs: i64) -> u128 {
    math::borrow_index_after(index, math::borrow_rate_bps_per_day(&CURVE, utilization), secs).unwrap()
}

fn wallet(env: &Env, who: &Keypair) -> u64 {
    env.token_balance(&ata(&who.pubkey(), &env.usdc_mint))
}

fn close_fee(env: &mut Env, trader: &Keypair, position: &Pubkey, at: u64) -> u64 {
    let margin = env.position_state(position).margin;
    let before = wallet(env, trader);
    env.close(trader, position, at).unwrap();
    margin - (wallet(env, trader) - before)
}

fn shrink(env: &mut Env, addr: &Pubkey, by: usize) {
    let mut acc = env.svm.get_account(addr).unwrap();
    let len = acc.data.len() - by;
    acc.data.truncate(len);
    acc.lamports = env.svm.minimum_balance_for_rent_exemption(len);
    env.svm.set_account(*addr, acc).unwrap();
}

#[test]
fn a_position_opened_before_the_start_pays_the_old_holding_fee_until_then_and_borrow_only_after() {
    let mut env = Env::with_pool_and(10_000 * USD, borrow_params);
    let market = env.create_market("BORROW-START", 30 * DAY);
    let trader = env.user(2_000 * USD);
    let pos = env.open(&trader, &market, 0, 900 * USD, 40_000, price(0.40)).unwrap();
    let opened = env.position_state(&pos);
    env.warp(3 * DAY);
    let curve = starting_now(&env);
    env.set_borrow_curve(curve).unwrap();
    let pool = env.pool_state();
    assert_eq!((pool.borrow_index, pool.borrow_index_ts, pool.borrow), (0, curve.start_ts, curve));
    assert_eq!(env.position_state(&pos).borrow_index, 0, "an open position's entry index is the index at the start");
    let util = utilization(&env);
    env.warp(2 * DAY);
    let fee = close_fee(&mut env, &trader, &pos, price(0.40));
    let flat = math::holding_fee(opened.notional, 5, opened.last_fee_ts, curve.start_ts).unwrap();
    let borrow = math::borrow_fee(opened.max_payout, grow(0, util, 2 * DAY), 0).unwrap();
    assert!(flat > 0 && borrow > 0);
    assert_eq!(fee, flat + borrow, "three days at the old holding fee, then two days of borrow fee");
    let back_charged = math::borrow_fee(opened.max_payout, grow(0, util, 5 * DAY), 0).unwrap();
    println!("flat {flat} for 3 days before the start, borrow {borrow} for 2 days after; 5 days of borrow would be {back_charged}");
    assert!(fee < back_charged, "no borrow fee for the days before the start");
}

#[test]
fn a_pool_and_position_from_before_the_upgrade_are_refused_until_resized_then_pay_no_back_charge() {
    let mut env = Env::with_pool_and(10_000 * USD, borrow_params);
    let market = env.create_market("BORROW-LEGACY", 30 * DAY);
    let trader = env.user(2_000 * USD);
    let pos = env.open(&trader, &market, 0, 900 * USD, 40_000, price(0.40)).unwrap();
    let before = env.position_state(&pos);
    let pool_before = env.pool_state();
    let pool = env.pool;
    let close_now = env.ixs_close(&trader.pubkey(), &pos, price(0.40), env.now());
    shrink(&mut env, &pool, POOL_NEW_BYTES);
    shrink(&mut env, &pos, POSITION_NEW_BYTES);
    assert_custom_err(env.send(&close_now, &trader, &[]), 3003);
    env.warp(DAY);

    let admin = env.admin.insecure_clone();
    let ixs = [env.ix_resize_pool(&admin.pubkey()), env.ix_upgrade_position(&admin.pubkey(), &pos)];
    env.send(&ixs, &admin, &[]).unwrap();
    assert_eq!(env.svm.get_account(&pool).unwrap().data.len(), 8 + <Pool as anchor_lang::Space>::INIT_SPACE);
    assert_eq!(env.svm.get_account(&pos).unwrap().data.len(), 8 + <Position as anchor_lang::Space>::INIT_SPACE);
    let after = env.position_state(&pos);
    assert_eq!(
        (after.borrow_index, after.margin, after.shares, after.max_payout, after.last_fee_ts),
        (0, before.margin, before.shares, before.max_payout, before.last_fee_ts),
    );
    let p = env.pool_state();
    assert_eq!(
        (p.lp_assets, p.reserved, p.total_margin, p.borrow_index, p.borrow),
        (pool_before.lp_assets, pool_before.reserved, pool_before.total_margin, 0, BorrowCurve::default()),
    );
    let ix = env.ix_upgrade_position(&admin.pubkey(), &pos);
    assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::AccountUpToDate);
    let ix = env.ix_resize_pool(&admin.pubkey());
    assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::AccountUpToDate);

    let curve = starting_now(&env);
    env.set_borrow_curve(curve).unwrap();
    let util = utilization(&env);
    env.warp(2 * DAY);
    let fee = close_fee(&mut env, &trader, &pos, price(0.40));
    let flat = math::holding_fee(before.notional, 5, before.last_fee_ts, curve.start_ts).unwrap();
    assert_eq!(fee, flat + math::borrow_fee(before.max_payout, grow(0, util, 2 * DAY), 0).unwrap());
}

#[test]
fn anyone_can_bring_an_old_position_up_to_date_and_its_bytes_are_unchanged() {
    let mut env = Env::with_pool_and(10_000 * USD, borrow_params);
    let market = env.create_market("BORROW-ANYONE", 30 * DAY);
    let trader = env.user(2_000 * USD);
    let pos = env.open(&trader, &market, 1, 300 * USD, 20_000, price(0.55)).unwrap();
    let original = env.svm.get_account(&pos).unwrap().data;
    shrink(&mut env, &pos, POSITION_NEW_BYTES);
    let stranger = env.user(0);
    let ix = env.ix_upgrade_position(&stranger.pubkey(), &pos);
    env.send(&[ix], &stranger, &[]).unwrap();
    assert_eq!(env.svm.get_account(&pos).unwrap().data, original, "zero-extended back to a zero entry index");
    let ix = env.ix_upgrade_position(&stranger.pubkey(), &market);
    assert_custom_err(env.send(&[ix], &stranger, &[]), 3002);
}

#[test]
fn each_interval_is_charged_at_the_utilization_that_held_during_it() {
    let mut env = Env::with_pool_and(10_000 * USD, borrow_params);
    let market = env.create_market("BORROW-UTIL", 30 * DAY);
    let (alice, bob, lp) = (env.user(2_000 * USD), env.user(2_000 * USD), env.user(20_000 * USD));
    env.set_borrow_curve(starting_now(&env)).unwrap();
    let a = env.open(&alice, &market, 0, 900 * USD, 40_000, price(0.40)).unwrap();
    let u1 = utilization(&env);
    env.warp(DAY);

    let b = env.open(&bob, &market, 1, 500 * USD, 40_000, price(0.60)).unwrap();
    let idx1 = grow(0, u1, DAY);
    assert_eq!(env.pool_state().borrow_index, idx1, "the open accrued the day at the old utilization first");
    assert_eq!(env.position_state(&b).borrow_index, idx1, "a new position enters at the current index");
    let u2 = utilization(&env);
    env.warp(DAY);

    env.lp_deposit(&lp, 10_000 * USD).unwrap();
    let idx2 = grow(idx1, u2, DAY);
    assert_eq!(env.pool_state().borrow_index, idx2, "a deposit changes utilization, so it accrues first too");
    let u3 = utilization(&env);
    env.warp(DAY);

    let pa = env.position_state(&a);
    let fee_a = close_fee(&mut env, &alice, &a, price(0.40));
    let idx3 = grow(idx2, u3, DAY);
    assert_eq!(fee_a, math::borrow_fee(pa.max_payout, idx3, 0).unwrap());
    let u4 = utilization(&env);
    env.warp(DAY);

    let pb = env.position_state(&b);
    let fee_b = close_fee(&mut env, &bob, &b, price(0.60));
    let idx4 = grow(idx3, u4, DAY);
    assert_eq!(fee_b, math::borrow_fee(pb.max_payout, idx4, idx1).unwrap(), "bob pays only from his own entry");

    let rate = |u| math::borrow_rate_bps_per_day(&CURVE, u);
    println!(
        "utilization bps {u1} {u2} {u3} {u4}; rate bps/day {} {} {} {}; alice paid {fee_a} on {} of payout, bob {fee_b} on {}",
        rate(u1), rate(u2), rate(u3), rate(u4), pa.max_payout, pb.max_payout,
    );
    assert!(u1 < 6_000 && u2 > 6_000 && u3 < u1 && u4 < u3, "utilization path {u1} {u2} {u3} {u4}");
    assert!(rate(u2) > rate(u1) && rate(u1) > rate(u3) && rate(u3) > rate(u4), "rates {} {} {} {}", rate(u1), rate(u2), rate(u3), rate(u4));
    assert!(rate(u2) - rate(u1) > 2 * (rate(u1) - rate(u3)), "past the kink the rate climbs much faster");
    assert_eq!(env.pool_state().reserved, 0);
}

#[test]
fn a_partial_close_pays_for_its_slice_and_the_rest_keeps_its_entry_index() {
    let mut env = Env::with_pool_and(10_000 * USD, borrow_params);
    let market = env.create_market("BORROW-REDUCE", 30 * DAY);
    let trader = env.user(2_000 * USD);
    env.set_borrow_curve(starting_now(&env)).unwrap();
    let pos = env.open(&trader, &market, 0, 900 * USD, 40_000, price(0.40)).unwrap();
    let u1 = utilization(&env);
    env.warp(DAY);

    let p = env.position_state(&pos);
    let half = p.shares / 2;
    let before = wallet(&env, &trader);
    env.reduce(&trader, &pos, half, price(0.40)).unwrap();
    let received = wallet(&env, &trader) - before;
    let idx1 = grow(0, u1, DAY);
    let left = env.position_state(&pos);
    let (slice_margin, _) = math::reduce_slice(p.margin, p.shares, p.entry_price, p.notional, half).unwrap();
    assert_eq!(slice_margin - received, math::borrow_fee(p.max_payout - left.max_payout, idx1, 0).unwrap());
    assert_eq!(left.borrow_index, 0, "the rest keeps its entry index and pays its share later");
    let u2 = utilization(&env);
    env.warp(DAY);

    let fee = close_fee(&mut env, &trader, &pos, price(0.40));
    assert_eq!(fee, math::borrow_fee(left.max_payout, grow(idx1, u2, DAY), 0).unwrap());
}

#[test]
fn the_start_is_never_in_the_past_never_moves_and_a_new_curve_applies_from_its_change() {
    let mut env = Env::with_pool_and(10_000 * USD, borrow_params);
    let t0 = env.now();
    assert_vault_err(env.set_borrow_curve(BorrowCurve { start_ts: t0 - 1, ..CURVE }), VaultError::BorrowStartInvalid);
    assert_vault_err(env.set_borrow_curve(BorrowCurve { start_ts: t0, kink_bps_per_day: 1, ..CURVE }), VaultError::InvalidBorrowCurve);
    let stranger = env.user(0);
    let ix = env.ix_set_borrow_curve(&stranger.pubkey(), BorrowCurve { start_ts: t0, ..CURVE });
    assert_vault_err(env.send(&[ix], &stranger, &[]), VaultError::Unauthorized);

    let market = env.create_market("BORROW-CURVE", 30 * DAY);
    let (trader, lp) = (env.user(2_000 * USD), env.user(1_000 * USD));
    let pos = env.open(&trader, &market, 0, 900 * USD, 40_000, price(0.40)).unwrap();
    let start = t0 + DAY;
    env.set_borrow_curve(BorrowCurve { start_ts: start, ..CURVE }).unwrap();
    env.warp(DAY / 2);
    env.lp_deposit(&lp, USD).unwrap();
    assert_eq!(env.pool_state().borrow_index, 0, "nothing accrues before the start");
    env.warp(DAY);
    let u1 = utilization(&env);

    let steeper = BorrowCurve { start_ts: start, kink_bps_per_day: 50, max_bps_per_day: 800, ..CURVE };
    env.set_borrow_curve(steeper).unwrap();
    let idx1 = grow(0, u1, DAY / 2);
    assert_eq!(env.pool_state().borrow_index, idx1, "the half day since the start is charged at the old curve");
    assert_vault_err(env.set_borrow_curve(BorrowCurve { start_ts: start + 1, ..steeper }), VaultError::BorrowStartInvalid);
    assert_vault_err(env.set_borrow_curve(BorrowCurve { start_ts: 0, ..steeper }), VaultError::BorrowStartInvalid);
    env.warp(DAY);

    let u2 = utilization(&env);
    let p = env.position_state(&pos);
    let fee = close_fee(&mut env, &trader, &pos, price(0.40));
    let flat = math::holding_fee(p.notional, 5, p.last_fee_ts, start).unwrap();
    let idx2 = math::borrow_index_after(idx1, math::borrow_rate_bps_per_day(&steeper, u2), DAY).unwrap();
    assert_eq!(fee, flat + math::borrow_fee(p.max_payout, idx2, 0).unwrap());
}

#[test]
fn settling_days_after_the_result_costs_no_more_borrow_than_settling_at_once() {
    let mut env = Env::with_pool_and(10_000 * USD, borrow_params);
    let market = env.create_market("LATE-SETTLE", DAY);
    let (a, b) = (env.user(1_000 * USD), env.user(1_000 * USD));
    env.set_borrow_curve(starting_now(&env)).unwrap();
    let pa = env.open(&a, &market, 0, 300 * USD, 40_000, price(0.40)).unwrap();
    let pb = env.open(&b, &market, 0, 300 * USD, 40_000, price(0.40)).unwrap();
    env.warp(DAY);
    env.resolve(&market, 0, false).unwrap();
    assert_eq!(env.market_state(&market).resolved_borrow_index, env.pool_state().borrow_index);
    let (wa, wb) = (wallet(&env, &a), wallet(&env, &b));
    let settler = env.user(0);
    env.settle(&settler, &pa).unwrap();
    env.warp(3 * DAY);
    env.settle(&settler, &pb).unwrap();
    let (paid_a, paid_b) = (wallet(&env, &a) - wa, wallet(&env, &b) - wb);
    assert!(paid_a > 300 * USD, "the winner was paid");
    assert_eq!(paid_b, paid_a, "a later settlement charges no borrow for time after the result");
}

#[test]
fn processing_hours_after_the_freeze_costs_no_more_borrow_than_processing_at_once() {
    let mut env = Env::with_pool_and(10_000 * USD, borrow_params);
    let market = env.create_market_reduce_only("LATE-CLOSING", 2 * DAY, DAY);
    let (a, b) = (env.user(1_000 * USD), env.user(1_000 * USD));
    env.set_borrow_curve(starting_now(&env)).unwrap();
    let pa = env.open(&a, &market, 0, 300 * USD, 40_000, price(0.40)).unwrap();
    let pb = env.open(&b, &market, 0, 300 * USD, 40_000, price(0.40)).unwrap();
    env.warp(DAY);
    env.freeze_closing(&market, [price(0.40), price(0.60)]).unwrap();
    let frozen = env.market_state(&market).frozen_borrow_index;
    assert!(frozen > 0, "the freeze records the pool's borrow index");
    let op = env.operator.insecure_clone();
    env.process_closing(&op, &pa).unwrap();
    env.warp(DAY / 2);
    env.process_closing(&op, &pb).unwrap();
    let (sa, sb) = (env.position_state(&pa), env.position_state(&pb));
    assert_eq!((sb.margin, sb.shares, sb.holding_fee_paid), (sa.margin, sa.shares, sa.holding_fee_paid));
    assert_eq!((sa.borrow_index, sb.borrow_index), (frozen, frozen), "the cut positions pay borrow from the freeze onward");
}

#[test]
fn a_client_that_does_not_pass_the_pool_still_freezes_and_resolves() {
    let mut env = Env::with_pool_and(10_000 * USD, borrow_params);
    let market = env.create_market_reduce_only("OLD-CLIENT", 2 * DAY, DAY);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 300 * USD, 40_000, price(0.40)).unwrap();
    env.warp(DAY);
    let operator = env.operator.insecure_clone();
    let mark = [price(0.40), price(0.60)];
    let push = env.ix_push_snapshot(&operator.pubkey(), &market, mark, mark, env.now(), vault::SourcePhase::Closed);
    let mut freeze = env.ix_freeze_closing(&operator.pubkey(), &market);
    freeze.accounts.pop();
    env.send(&[push, freeze], &operator, &[]).unwrap();
    env.process_closing(&operator, &p).unwrap();
    env.warp(DAY + 60);
    let push = env.ix_push_snapshot(&operator.pubkey(), &market, [vault::PRICE_SCALE, 0], [vault::PRICE_SCALE, 0], env.now(), vault::SourcePhase::ResolvedYes);
    let mut resolve = env.ix_resolve_market(&operator.pubkey(), &market);
    resolve.accounts.pop();
    env.send(&[push, resolve], &operator, &[]).unwrap();
    let m = env.market_state(&market);
    assert_eq!((m.frozen_borrow_index, m.resolved_borrow_index), (0, 0));
    let settler = env.user(0);
    env.settle(&settler, &p).unwrap();
}
