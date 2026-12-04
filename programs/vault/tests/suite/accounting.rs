use anchor_lang::prelude::Pubkey;
use solana_keypair::Keypair;
use solana_signer::Signer;
use vault::{error::VaultError, math, ConfigParams, MAX_PROFIT_FEE_BPS};

use crate::common::*;

fn costly_hold(operator: Pubkey) -> ConfigParams {
    ConfigParams { holding_fee_bps_per_day: 100, ..default_params(operator) }
}

#[test]
fn add_margin_takes_a_fee_above_the_margin_from_the_deposit_and_never_writes_it_off() {
    let mut env = Env::with_pool_and(100_000 * USD, costly_hold);
    let market = env.create_market("ACC-FEE", 60 * 86_400);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 10 * USD, 40_000, price(0.50)).unwrap();
    env.warp(30 * 86_400);
    let before = env.position_state(&p);
    let fee = math::holding_fee(before.notional, 100, before.last_fee_ts, env.now()).unwrap();
    assert!(fee > before.margin, "the fee owed, {fee}, is above the margin, {}", before.margin);

    let ix = env.ix_add_margin(&trader.pubkey(), &p, fee - before.margin - 1);
    assert_vault_err(env.send(&[ix], &trader, &[]), VaultError::FeesExceedMargin);

    let pool_before = env.pool_state();
    let ix = env.ix_add_margin(&trader.pubkey(), &p, 5 * USD);
    env.send(&[ix], &trader, &[]).unwrap();
    let after = env.position_state(&p);
    assert_eq!(after.holding_fee_paid, before.holding_fee_paid + fee);
    assert_eq!(after.margin, before.margin + 5 * USD - fee);
    assert_eq!(env.pool_state().lp_assets, pool_before.lp_assets + fee);
}

#[test]
fn a_partial_liquidation_keeps_only_the_remaining_shares_fees_and_a_void_refunds_only_those() {
    let mut env = Env::with_pool_and(1_000_000 * USD, insurance_params);
    let market = env.create_market("ACC-LIQ", 2 * 86_400);
    let trader = env.user(200 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    env.warp(3_600);
    let before = env.position_state(&p);
    let fee = math::holding_fee(before.notional, env.config_state().holding_fee_bps_per_day, before.last_fee_ts, env.now()).unwrap();
    env.liquidate(&p, 375_500).unwrap();
    let after = env.position_state(&p);
    assert!(after.shares > 0 && after.shares < before.shares, "a partial liquidation");
    let closed = before.shares - after.shares;
    let paid = before.holding_fee_paid + fee;
    assert_eq!(after.open_fee, before.open_fee - math::mul_div_floor(before.open_fee, closed, before.shares).unwrap());
    assert_eq!(after.holding_fee_paid, paid - math::mul_div_floor(paid, closed, before.shares).unwrap());

    env.resolve(&market, 0, true).unwrap();
    let wallet = env.usdc(&trader.pubkey());
    let relayer = env.user(0);
    env.settle(&relayer, &p).unwrap();
    assert_eq!(env.usdc(&trader.pubkey()) - wallet, after.margin + after.open_fee + after.holding_fee_paid);
}

#[test]
fn a_cut_to_1x_keeps_only_the_kept_shares_fees_on_record() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market_reduce_only("ACC-CUT", 3_600, 300);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.50)).unwrap();
    env.warp(3_600 - 300);
    let before = env.position_state(&p);
    let fee = math::holding_fee(before.notional, 5, before.last_fee_ts, env.now()).unwrap();
    env.deleverage(&p, price(0.60)).unwrap();
    let after = env.position_state(&p);
    let closed = before.shares - after.shares;
    assert!(closed > 0);
    let paid = before.holding_fee_paid + fee;
    assert_eq!(after.open_fee, before.open_fee - math::mul_div_floor(before.open_fee, closed, before.shares).unwrap());
    assert_eq!(after.holding_fee_paid, paid - math::mul_div_floor(paid, closed, before.shares).unwrap());
    assert_eq!(after.margin_added, 0);
}

#[test]
fn the_faucet_limit_runs_for_24_hours_from_the_first_claim_not_per_utc_day() {
    let mut env = Env::with_pool(1_000 * USD);
    let limit = env.config_state().faucet_daily_limit;
    let midnight = (env.now() / 86_400 + 1) * 86_400;
    env.set_time(midnight - 60);
    let payer = env.user(0);
    let user = Keypair::new();
    let ix = env.ix_faucet(&payer.pubkey(), &user.pubkey(), limit);
    env.send(&[ix], &payer, &[&user]).unwrap();

    env.set_time(midnight + 60);
    let ix = env.ix_faucet(&payer.pubkey(), &user.pubkey(), USD);
    assert_vault_err(env.send(&[ix], &payer, &[&user]), VaultError::FaucetLimitExceeded);

    env.set_time(midnight - 60 + 86_400);
    let ix = env.ix_faucet(&payer.pubkey(), &user.pubkey(), limit - 1);
    env.send(&[ix], &payer, &[&user]).unwrap();
}

#[test]
fn the_faucet_limit_is_per_receiving_key_so_sybil_limits_stay_off_chain() {
    let mut env = Env::with_pool(1_000 * USD);
    let limit = env.config_state().faucet_daily_limit;
    let payer = env.user(0);
    for _ in 0..2 {
        let user = Keypair::new();
        let ix = env.ix_faucet(&payer.pubkey(), &user.pubkey(), limit);
        env.send(&[ix], &payer, &[&user]).unwrap();
        assert_eq!(env.usdc(&user.pubkey()), limit);
    }
}

#[test]
fn the_profit_fee_cannot_exceed_half_of_gains() {
    let mut env = Env::with_pool(1_000 * USD);
    let admin = env.admin.insecure_clone();
    let operator = env.operator.pubkey();
    let ix = env.ix_set_config(&admin.pubkey(), ConfigParams { profit_fee_bps: MAX_PROFIT_FEE_BPS + 1, ..default_params(operator) });
    assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::InvalidConfig);
    let ix = env.ix_set_config(&admin.pubkey(), ConfigParams { profit_fee_bps: MAX_PROFIT_FEE_BPS, ..default_params(operator) });
    env.send(&[ix], &admin, &[]).unwrap();
    assert_eq!(env.config_state().profit_fee_bps, 5_000);
}
