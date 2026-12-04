use solana_signer::Signer;
use vault::{error::VaultError, math, Position};

use crate::common::*;

fn liquidatable_at(env: &Env, pos: &Position, mark: u64) -> bool {
    let cfg = env.config_state();
    let floor = math::liq_floor_for(cfg.liq_floor, cfg.liq_floor_entry_bps, pos.entry_price).unwrap();
    let fee = math::holding_fee(pos.notional, cfg.holding_fee_bps_per_day, pos.last_fee_ts, env.now()).unwrap();
    math::position_liquidatable(pos.margin, pos.open_fee, pos.holding_fee_paid, pos.shares, pos.entry_price, mark, fee, cfg.maint_margin_bps, floor).unwrap()
}

fn boundary(env: &Env, pos: &Position) -> u64 {
    let (mut lo, mut hi) = (0u64, pos.entry_price);
    while hi - lo > 1 {
        let mid = (lo + hi) / 2;
        if liquidatable_at(env, pos, mid) { lo = mid } else { hi = mid }
    }
    lo
}

#[test]
fn a_partial_close_pays_exactly_the_program_math_and_the_rest_keeps_its_entry_and_liquidation_price() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("REDUCE", 7_200);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    env.warp(600);
    let before = env.position_state(&p);
    let line_before = boundary(&env, &before);
    let cfg = env.config_state();
    let half = before.shares / 2;
    let (slice_margin, slice_notional) = math::reduce_slice(before.margin, before.shares, before.entry_price, before.notional, half).unwrap();
    let fee = math::holding_fee(slice_notional, cfg.holding_fee_bps_per_day, before.last_fee_ts, env.now()).unwrap();
    let c = math::close_amounts(slice_margin, half, before.entry_price, price(0.45), fee, cfg.profit_fee_bps, cfg.protocol_share_bps).unwrap();

    let had = env.usdc(&trader.pubkey());
    env.reduce(&trader, &p, half, price(0.45)).unwrap();
    assert_eq!(env.usdc(&trader.pubkey()) - had, c.to_trader);
    let after = env.position_state(&p);
    assert_eq!((after.shares, after.margin, after.entry_price), (before.shares - half, before.margin - slice_margin, before.entry_price));
    assert_eq!(after.last_fee_ts, before.last_fee_ts, "the rest keeps accruing from the same time");
    let line_after = boundary(&env, &after);
    assert!(line_before.abs_diff(line_after) <= 1, "liquidation line {line_before} -> {line_after}");

    env.close(&trader, &p, price(0.45)).unwrap();
    assert!(!env.exists(&p));
}

#[test]
fn a_position_close_to_liquidation_can_still_be_reduced() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("REDUCE-EDGE", 7_200);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    let pos = env.position_state(&p);
    let line = boundary(&env, &pos);
    env.reduce(&trader, &p, pos.shares / 4, line + 1).unwrap();
    let after = env.position_state(&p);
    assert!(!liquidatable_at(&env, &after, line + 1));
    assert!(liquidatable_at(&env, &after, line - 1));
    env.liquidate(&p, line - 1).unwrap();
}

#[test]
fn a_reduce_must_leave_the_minimum_margin_and_cannot_close_everything() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("REDUCE-MIN", 7_200);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 10 * USD, 10_000, price(0.40)).unwrap();
    let pos = env.position_state(&p);
    assert_vault_err(env.reduce(&trader, &p, pos.shares - pos.shares / 20, price(0.40)), VaultError::ReduceLeavesTooLittle);
    assert_vault_err(env.reduce(&trader, &p, pos.shares, price(0.40)), VaultError::InvalidAmount);
    assert_vault_err(env.reduce(&trader, &p, 0, price(0.40)), VaultError::InvalidAmount);
    env.reduce(&trader, &p, pos.shares / 2, price(0.40)).unwrap();
}

#[test]
fn a_reduce_quote_is_bound_to_its_size_and_cannot_be_a_close_quote() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("REDUCE-QUOTE", 7_200);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
    let shares = env.position_state(&p).shares;
    let q = env.reduce_quote(&trader.pubkey(), &p, shares / 4, price(0.40), env.now());
    let ixs = [Env::ix_quote(&env.price_signer, &q), env.ix_reduce(&trader.pubkey(), &p, shares / 2, price(0.40), q.price_ts, q.expiry)];
    assert_vault_err(env.send(&ixs, &trader, &[]), VaultError::QuoteMismatch);
    let close = env.close_quote(&trader.pubkey(), &p, price(0.40), env.now());
    let ixs = [Env::ix_quote(&env.price_signer, &close), env.ix_reduce(&trader.pubkey(), &p, close.max_size, price(0.40), close.price_ts, close.expiry)];
    assert_vault_err(env.send(&ixs, &trader, &[]), VaultError::QuoteMismatch);
}

#[test]
fn the_minimum_hold_applies_to_a_reduce_too() {
    let mut env = Env::with_pool(100_000 * USD);
    let admin = env.admin.insecure_clone();
    let mut params = default_params(env.operator.pubkey());
    params.min_hold_secs = 60;
    let ix = env.ix_set_config(&admin.pubkey(), params);
    env.send(&[ix], &admin, &[]).unwrap();
    let market = env.create_market("REDUCE-HOLD", 7_200);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
    let half = env.position_state(&p).shares / 2;
    assert_vault_err(env.reduce(&trader, &p, half, price(0.40)), VaultError::HoldTimeNotMet);
    env.warp(60);
    env.reduce(&trader, &p, half, price(0.40)).unwrap();
}

#[test]
fn a_partial_close_quote_works_once_and_a_newer_price_is_needed_for_the_next() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("RED-ONCE", 2 * 86_400);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
    let quarter = env.position_state(&p).shares / 4;
    let now = env.now();
    let q = env.reduce_quote(&trader.pubkey(), &p, quarter, price(0.40), now);
    let ixs = [Env::ix_quote(&env.price_signer, &q), env.ix_reduce(&trader.pubkey(), &p, quarter, price(0.40), q.price_ts, q.expiry)];
    env.send(&ixs, &trader, &[]).unwrap();
    assert_eq!(env.position_state(&p).last_quote_ts, now);
    assert_vault_err(env.send(&ixs, &trader, &[]), VaultError::NonceReused);
    env.warp(1);
    env.reduce(&trader, &p, quarter, price(0.40)).unwrap();
}
