use anchor_lang::prelude::Pubkey;
use solana_signer::Signer;
use vault::{error::VaultError, math, KeeperReward, PRICE_SCALE};

use crate::common::*;

fn snapshot(env: &mut Env, position: &Pubkey, mark: u64) {
    let operator = env.operator.insecure_clone();
    let pos = env.position_state(position);
    let ix = env.ix_snapshot_at(&pos.market, pos.outcome, mark, env.now());
    env.send(&[ix], &operator, &[]).unwrap();
}

fn unhealthy(env: &mut Env, name: &str) -> (Pubkey, Pubkey) {
    let market = env.create_market(name, 2 * 86_400);
    let trader = env.user(200 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    snapshot(env, &p, 375_500);
    (market, p)
}

fn liquidated_by_a_stranger(paid: bool) -> (Env, Pubkey, u64, u64) {
    let mut env = Env::with_pool_and(1_000_000 * USD, insurance_params);
    env.set_keeper_reward(KeeperReward { amount: USD / 2, cap_bps: 100 }).unwrap();
    let (_, p) = unhealthy(&mut env, "KEEP-PAY");
    let keeper = env.user(0);
    let before = env.position_state(&p).shares;
    let account = paid.then(|| ata(&keeper.pubkey(), &env.usdc_mint));
    let ix = env.ix_liquidate_paying(&keeper.pubkey(), &p, account);
    env.send(&[ix], &keeper, &[]).unwrap();
    let closed = before - env.position_state(&p).shares;
    let earned = env.usdc(&keeper.pubkey());
    (env, p, closed, earned)
}

#[test]
fn any_wallet_can_liquidate_against_the_operators_snapshot_and_earns_the_capped_reward() {
    let (unpaid, _, closed_unpaid, earned_unpaid) = liquidated_by_a_stranger(false);
    let (paid, p, closed, earned) = liquidated_by_a_stranger(true);
    assert_eq!(closed, closed_unpaid);
    assert!(closed > 0 && paid.position_state(&p).shares > 0, "a partial liquidation");
    let reward = (USD / 2).min(math::position_value(closed, 375_500).unwrap() / 100);
    assert!(reward > 0);
    assert_eq!((earned_unpaid, earned), (0, reward), "the fixed reward, capped at 1% of the value liquidated");
    assert_eq!(paid.pool_state().lp_assets, unpaid.pool_state().lp_assets - reward, "paid out of LP assets");
}

#[test]
fn a_liquidation_without_a_reward_account_pays_nothing() {
    let mut env = Env::with_pool_and(1_000_000 * USD, insurance_params);
    env.set_keeper_reward(KeeperReward { amount: USD / 2, cap_bps: 100 }).unwrap();
    let (_, p) = unhealthy(&mut env, "KEEP-NONE");
    let keeper = env.user(0);
    let ix = env.ix_liquidate(&keeper.pubkey(), &p);
    env.send(&[ix], &keeper, &[]).unwrap();
    assert_eq!(env.usdc(&keeper.pubkey()), 0);
}

#[test]
fn a_second_liquidation_at_the_same_snapshot_is_refused() {
    let mut env = Env::with_pool_and(1_000_000 * USD, insurance_params);
    let (_, p) = unhealthy(&mut env, "KEEP-TWICE");
    let first = env.user(0);
    let ix = env.ix_liquidate(&first.pubkey(), &p);
    env.send(&[ix], &first, &[]).unwrap();
    assert!(env.exists(&p), "partly liquidated, still open");
    let second = env.user(0);
    let ix = env.ix_liquidate(&second.pubkey(), &p);
    assert_vault_err(env.send(&[ix], &second, &[]), VaultError::NotLiquidatable);
}

#[test]
fn a_healthy_position_cannot_be_liquidated_by_anyone() {
    let mut env = Env::with_pool_and(1_000_000 * USD, insurance_params);
    let market = env.create_market("KEEP-OK", 2 * 86_400);
    let trader = env.user(200 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    snapshot(&mut env, &p, price(0.40));
    let keeper = env.user(0);
    let ix = env.ix_liquidate(&keeper.pubkey(), &p);
    assert_vault_err(env.send(&[ix], &keeper, &[]), VaultError::NotLiquidatable);
}

#[test]
fn any_wallet_can_cut_a_position_to_1x_in_reduce_only() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market_reduce_only("KEEP-CUT", 3_600, 300);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.50)).unwrap();
    env.warp(3_600 - 300);
    snapshot(&mut env, &p, price(0.55));
    let keeper = env.user(0);
    let ix = env.ix_deleverage(&keeper.pubkey(), &p);
    env.send(&[ix], &keeper, &[]).unwrap();
    let pos = env.position_state(&p);
    assert!(pos.margin as u128 * PRICE_SCALE as u128 >= pos.shares as u128 * pos.entry_price as u128, "fully paid after the cut");
}

#[test]
fn anyone_closes_a_market_once_its_close_time_passes_and_only_the_operator_before() {
    let mut env = Env::with_pool(100_000 * USD);
    let early = env.create_market("KEEP-EARLY", 3_600);
    let due = env.create_market("KEEP-DUE", 3_600);
    let keeper = env.user(0);
    let ix = env.ix_close_market(&keeper.pubkey(), &due);
    assert_vault_err(env.send(&[ix], &keeper, &[]), VaultError::Unauthorized);
    env.close_market(&early).unwrap();
    env.warp(3_600);
    let ix = env.ix_close_market(&keeper.pubkey(), &due);
    env.send(&[ix], &keeper, &[]).unwrap();
    assert_eq!(env.market_state(&due).status, vault::MarketStatus::Closed);
}

#[test]
fn the_keeper_reward_is_bounded_and_set_only_by_the_admin() {
    let mut env = Env::with_pool(1_000 * USD);
    assert_vault_err(env.set_keeper_reward(KeeperReward { amount: 10 * USD + 1, cap_bps: 100 }), VaultError::InvalidKeeperReward);
    assert_vault_err(env.set_keeper_reward(KeeperReward { amount: USD, cap_bps: 1_001 }), VaultError::InvalidKeeperReward);
    env.set_keeper_reward(KeeperReward { amount: 10 * USD, cap_bps: 1_000 }).unwrap();
    assert_eq!(env.pool_state().keeper_reward, KeeperReward { amount: 10 * USD, cap_bps: 1_000 });
}

#[test]
fn the_reward_never_exceeds_the_cap_or_the_pools_free_liquidity() {
    assert_eq!(math::keeper_reward(USD, 100, 50 * USD, 1_000 * USD).unwrap(), USD / 2);
    assert_eq!(math::keeper_reward(USD, 100, 500 * USD, 1_000 * USD).unwrap(), USD);
    assert_eq!(math::keeper_reward(USD, 100, 500 * USD, 3).unwrap(), 3);
    assert_eq!(math::keeper_reward(0, 1_000, 500 * USD, 1_000 * USD).unwrap(), 0);
}
