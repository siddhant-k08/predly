
use anchor_lang::prelude::Pubkey;
use solana_keypair::Keypair;
use solana_signer::Signer;
use vault::{error::VaultError, math, MarketStatus};

use crate::common::*;

fn rule() -> math::LiquidationRule {
    math::LiquidationRule {
        maint_bps: 2_000,
        floor: 50_000,
        partial: true,
        target_bps: 3_000,
        penalty_bps: 5_000,
        min_remaining_bps: 1_000,
        min_partial_value: 10 * USD,
        profit_fee_bps: 1_000,
        protocol_share_bps: 3_000,
    }
}

fn four_x(env: &mut Env, id: &str) -> (Keypair, Pubkey) {
    let market = env.create_market(id, 3_600);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    (trader, p)
}

#[test]
fn a_partial_liquidation_restores_health_and_keeps_the_rest_open() {
    let mut env = Env::with_pool_and(100_000 * USD, provisional_params);
    let (trader, p) = four_x(&mut env, "FAIR-PARTIAL");
    let before = env.position_state(&p);
    let pool_before = env.pool_state();

    env.liquidate(&p, 375_500).unwrap();
    let after = env.position_state(&p);
    assert_eq!((after.shares, after.margin), (500_000_000, 68_575_000));
    assert_vault_err(env.liquidate(&p, 375_500), VaultError::NotLiquidatable);

    assert_eq!(env.usdc(&trader.pubkey()), 0);
    let pool = env.pool_state();
    assert_eq!(pool.lp_assets, pool_before.lp_assets + 31_025_000);
    assert_eq!(pool.total_margin, pool_before.total_margin - 31_025_000);
    assert_eq!(pool.reserved, pool_before.reserved - (before.max_payout - after.max_payout));
    assert_eq!(pool.open_positions, 1);
    let m = env.market_state(&before.market);
    assert_eq!((m.reserved, m.open_interest, m.open_positions), (after.max_payout, after.notional, 1));

    env.close(&trader, &p, 375_500).unwrap();
    assert!(env.usdc(&trader.pubkey()) > 56 * USD, "the rest's equity comes back on close");
}

#[test]
fn a_full_liquidation_returns_the_remainder_to_the_trader() {
    let mut env = Env::with_pool_and(100_000 * USD, provisional_params);
    let (trader, p) = four_x(&mut env, "FAIR-FULL");
    let pool_before = env.pool_state();
    env.liquidate(&p, price(0.31)).unwrap();
    assert!(!env.exists(&p));
    assert_eq!(env.usdc(&trader.pubkey()), 4_800_000);
    let pool = env.pool_state();
    assert_eq!(pool.lp_assets, pool_before.lp_assets + 94_800_000);
    assert_eq!((pool.reserved, pool.total_margin, pool.open_positions), (0, 0, 0));
}

#[test]
fn a_small_position_is_liquidated_in_full() {
    let mut env = Env::with_pool_and(100_000 * USD, provisional_params);
    let market = env.create_market("FAIR-SMALL", 3_600);
    let trader = env.user(2 * USD);
    let p = env.open(&trader, &market, 0, 2 * USD, 40_000, price(0.40)).unwrap();
    let pos = env.position_state(&p);
    let expected = math::liquidation_amounts(pos.margin, pos.shares, pos.entry_price, 375_500, 0, &rule()).unwrap();
    assert!(expected.full && expected.to_trader > 0);
    env.liquidate(&p, 375_500).unwrap();
    assert!(!env.exists(&p));
    assert_eq!(env.usdc(&trader.pubkey()), expected.to_trader);
}

#[test]
fn a_gap_through_bankruptcy_returns_nothing() {
    let mut env = Env::with_pool_and(100_000 * USD, provisional_params);
    let (trader, p) = four_x(&mut env, "FAIR-GAP");
    let pool_before = env.pool_state();
    env.liquidate(&p, price(0.10)).unwrap();
    assert!(!env.exists(&p));
    assert_eq!(env.usdc(&trader.pubkey()), 0);
    assert_eq!(env.pool_state().lp_assets, pool_before.lp_assets + 99_600_000, "the pool takes the margin");
}

#[test]
fn the_floor_liquidates_near_bankruptcy_before_the_ratio_does() {
    let mut env = Env::with_pool_and(100_000 * USD, provisional_params);
    let market = env.create_market("FAIR-FLOOR", 3_600);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 15_000, price(0.30)).unwrap();
    assert_vault_err(env.liquidate(&p, 150_301), VaultError::NotLiquidatable);
    env.liquidate(&p, 150_300).unwrap();
    assert_eq!(env.position_state(&p).shares, 250_000_000, "half closes, leaving 2.5c of room");

    let mut legacy = Env::with_pool(100_000 * USD);
    let market = legacy.create_market("FAIR-FLOOR", 3_600);
    let trader = legacy.user(100 * USD);
    let q = legacy.open(&trader, &market, 0, 100 * USD, 15_000, price(0.30)).unwrap();
    assert_vault_err(legacy.liquidate(&q, 150_300), VaultError::NotLiquidatable);
}

#[test]
fn in_reduce_only_a_position_with_equity_is_cut_not_liquidated() {
    let mut env = Env::with_pool_and(100_000 * USD, provisional_params);
    let market = env.create_market_reduce_only("FAIR-RO", 3_600, 300);
    let trader = env.user(200 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    let q = env.open(&trader, &market, 0, 100 * USD, 40_000, price(0.40)).unwrap();
    env.warp(3_600 - 300);
    assert_eq!(env.market_state(&market).phase(env.now()), MarketStatus::ReduceOnly);
    assert_vault_err(env.liquidate(&p, 375_500), VaultError::CutNotLiquidate);
    env.deleverage(&p, 375_500).unwrap();
    assert_vault_err(env.deleverage(&q, price(0.29)), VaultError::PositionInsolvent);
    env.liquidate(&q, price(0.29)).unwrap();
    assert!(!env.exists(&q));
}

#[test]
fn sponsored_positions_refund_rent_to_the_sponsor_on_a_full_liquidation() {
    let mut env = Env::with_pool_and(100_000 * USD, provisional_params);
    let market = env.create_market("FAIR-SPONSOR", 3_600);
    let burner = Keypair::new();
    let admin = env.admin.insecure_clone();
    litesvm_token::CreateAssociatedTokenAccount::new(&mut env.svm, &admin, &env.usdc_mint.clone())
        .owner(&burner.pubkey())
        .send()
        .unwrap();
    let ix = env.ix_admin_mint(&admin.pubkey(), &ata(&burner.pubkey(), &env.usdc_mint), 100 * USD);
    env.send(&[ix], &admin, &[]).unwrap();
    let sponsor = env.user(0);
    let nonce = env.next_nonce();
    let ixs = env.ixs_open(&sponsor.pubkey(), &burner.pubkey(), &market, nonce, 0, 100 * USD, 40_000, price(0.40), env.now());
    env.send(&ixs, &sponsor, &[&burner]).unwrap();
    let p = Env::position_address(&burner.pubkey(), &market, nonce);
    let rent = env.lamports(&p);
    let before = env.lamports(&sponsor.pubkey());

    env.liquidate(&p, price(0.31)).unwrap();
    assert!(!env.exists(&p));
    assert_eq!(env.lamports(&sponsor.pubkey()), before + rent, "the rent back; the sponsor signs nothing here");
    assert_eq!(env.usdc(&burner.pubkey()), 4_800_000);
}

#[test]
fn the_owner_usdc_account_is_recreated_if_closed() {
    let mut env = Env::with_pool_and(100_000 * USD, provisional_params);
    let (trader, p) = four_x(&mut env, "FAIR-ATA");
    let owner_ata = ata(&trader.pubkey(), &env.usdc_mint);
    assert_eq!(env.usdc(&trader.pubkey()), 0);
    litesvm_token::CloseAccount::new(&mut env.svm, &trader, &owner_ata, &trader.pubkey())
        .owner(&trader)
        .send()
        .unwrap();
    assert!(!env.exists(&owner_ata));
    env.liquidate(&p, price(0.31)).unwrap();
    assert_eq!(env.usdc(&trader.pubkey()), 4_800_000, "paid into a new account the operator funded");
}

#[test]
fn a_fully_paid_position_is_never_liquidated() {
    let mut env = Env::with_pool_and(100_000 * USD, provisional_params);
    let market = env.create_market("FAIR-1X", 60 * 86_400);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 10_000, price(0.50)).unwrap();
    env.warp(30 * 86_400);
    let pos = env.position_state(&p);
    let fee = math::holding_fee(pos.notional, 5, pos.last_fee_ts, env.now()).unwrap();
    assert_eq!(math::bankruptcy_price(pos.margin, pos.shares, pos.entry_price, fee).unwrap(), 8_000);
    assert!(math::liquidation_due(pos.margin, pos.shares, pos.entry_price, 15_000, fee, 2_000, 50_000).unwrap());
    assert_vault_err(env.liquidate(&p, 15_000), VaultError::NotLiquidatable);
    assert_vault_err(env.liquidate(&p, 10_000), VaultError::NotLiquidatable);
    assert_vault_err(env.liquidate(&p, 0), VaultError::NotLiquidatable);
    assert!(env.exists(&p), "still open: it can recover, or settle at $1 or $0");
}

#[test]
fn an_open_that_is_already_liquidatable_is_refused() {
    let mut env = Env::with_pool_and(100_000 * USD, provisional_params);
    let market = env.create_market("FAIR-OPEN", 3_600);
    let trader = env.user(1_000 * USD);
    let res = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.10));
    assert_vault_err(res.map(|_| Default::default()), VaultError::OpenWouldBeLiquidatable);
    env.open(&trader, &market, 0, 100 * USD, 15_000, price(0.10)).unwrap();
    env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.11)).unwrap();
    let mut legacy = Env::with_pool(100_000 * USD);
    let market = legacy.create_market("FAIR-OPEN", 3_600);
    let trader = legacy.user(100 * USD);
    legacy.open(&trader, &market, 0, 100 * USD, 20_000, price(0.10)).unwrap();
}
