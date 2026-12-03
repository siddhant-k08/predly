
use solana_signer::Signer;
use vault::error::VaultError;

use crate::common::*;

#[test]
fn deposit_and_withdraw_round_trip() {
    let mut env = Env::new();
    let lp = env.user(10_000 * USD);
    env.lp_deposit(&lp, 10_000 * USD).unwrap();
    assert_eq!(env.lp_shares(&lp.pubkey()), 10_000 * USD, "first deposit is 1:1");
    assert_eq!(env.pool_state().lp_assets, 10_000 * USD);
    assert_eq!(env.usdc(&lp.pubkey()), 0);

    env.lp_withdraw(&lp, 4_000 * USD).unwrap();
    assert_eq!(env.usdc(&lp.pubkey()), 4_000 * USD);
    env.lp_withdraw(&lp, 6_000 * USD).unwrap();
    assert_eq!(env.usdc(&lp.pubkey()), 10_000 * USD);
    assert_eq!(env.lp_shares(&lp.pubkey()), 0);
    assert_eq!(env.pool_state().lp_assets, 0);

    assert_vault_err(env.lp_deposit(&lp, 0), VaultError::InvalidAmount);
    assert_vault_err(env.lp_withdraw(&lp, 0), VaultError::InvalidAmount);
}

#[test]
fn reserve_locks_the_last_lp() {
    let mut env = Env::new();
    let lp = env.user(10_000 * USD);
    env.lp_deposit(&lp, 10_000 * USD).unwrap();
    let market = env.create_market("LP-LAST", 3_600);
    let trader = env.user(100 * USD);
    let position = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();

    let all = env.lp_shares(&lp.pubkey());
    assert_vault_err(env.lp_withdraw(&lp, all), VaultError::InsufficientPoolLiquidity);

    let pool = env.pool_state();
    let free = pool.lp_assets - pool.reserved;
    let supply = all;
    let mut shares = (free as u128 * (supply as u128 + 1_000_000) / (pool.lp_assets as u128 + 1_000_000)) as u64;
    while vault::math::lp_assets_for_shares(shares, pool.lp_assets, supply).unwrap() > free {
        shares -= 1;
    }
    env.lp_withdraw(&lp, shares).unwrap();
    let pool = env.pool_state();
    assert!(pool.lp_assets >= pool.reserved);
    assert!(pool.lp_assets - pool.reserved < 2, "withdrew all free liquidity");

    env.close(&trader, &position, price(0.40)).unwrap();
    assert_eq!(env.pool_state().reserved, 0);
    let rest = env.lp_shares(&lp.pubkey());
    env.lp_withdraw(&lp, rest).unwrap();
    assert_eq!(env.lp_shares(&lp.pubkey()), 0);
}

#[test]
fn share_price_reflects_realised_results() {
    let mut env = Env::new();
    let lp1 = env.user(20_000 * USD);
    env.lp_deposit(&lp1, 20_000 * USD).unwrap();

    let market = env.create_market("LP-PRICE", 3_600);
    let trader = env.user(200 * USD);
    let p = env.open(&trader, &market, 0, 200 * USD, 20_000, price(0.40)).unwrap();
    env.close(&trader, &p, price(0.35)).unwrap();
    let pool = env.pool_state();
    assert_eq!(pool.lp_assets, 20_000 * USD + 50 * USD + usd(0.40));

    let lp2 = env.user(1_000 * USD);
    env.lp_deposit(&lp2, 1_000 * USD).unwrap();
    let s2 = env.lp_shares(&lp2.pubkey());
    assert!(s2 < 1_000 * USD);
    assert_eq!(
        s2,
        vault::math::lp_shares_for_deposit(1_000 * USD, pool.lp_assets, 20_000 * USD).unwrap()
    );

    let shares = env.lp_shares(&lp1.pubkey());
    env.lp_withdraw(&lp1, shares).unwrap();
    assert!(env.usdc(&lp1.pubkey()) > 20_000 * USD);
}
