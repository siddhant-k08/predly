
use solana_keypair::Keypair;
use solana_signer::Signer;
use vault::{error::VaultError, math, MarketStatus, PRICE_SCALE};

use crate::common::*;

#[test]
fn resolve_yes_and_settle_both_sides() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("RESOLVE-YES", 3_600);
    let alice = env.user(200 * USD);
    let bob = env.user(100 * USD);
    let a = env.open(&alice, &market, 0, 200 * USD, 20_000, price(0.40)).unwrap();
    let b = env.open(&bob, &market, 1, 100 * USD, 20_000, price(0.60)).unwrap();
    let pos_a = env.position_state(&a);

    assert_vault_err(env.resolve(&market, 0, false), VaultError::MarketNotPastClose);

    env.warp(3_600);
    env.close_market(&market).unwrap();
    assert_eq!(env.market_state(&market).status, MarketStatus::Closed);
    env.resolve(&market, 0, false).unwrap();
    let m = env.market_state(&market);
    assert_eq!((m.status, m.winning_outcome, m.resolved_ts), (MarketStatus::Settling, 0, env.now()));
    assert_eq!(m.settle_deadline, m.resolved_ts + 3_600);

    let relayer = env.user(0);
    env.warp(600);
    env.settle(&relayer, &a).unwrap();
    env.settle(&relayer, &b).unwrap();

    let fee = math::holding_fee(pos_a.notional, 5, pos_a.last_fee_ts, m.resolved_ts).unwrap();
    let expected = math::close_amounts(
        pos_a.margin, pos_a.shares, pos_a.entry_price, PRICE_SCALE, fee, 1_000, 3_000,
    )
    .unwrap();
    assert_eq!(env.usdc(&alice.pubkey()), expected.to_trader);
    assert!(expected.to_trader > usd(739.50) && expected.to_trader <= usd(739.60));
    assert_eq!(env.usdc(&bob.pubkey()), 0, "losing side gets nothing");

    let pool = env.pool_state();
    assert_eq!((pool.reserved, pool.total_margin, pool.open_positions), (0, 0, 0));
    assert_eq!(pool.protocol_fees, expected.to_protocol);
    let m = env.market_state(&market);
    assert_eq!((m.reserved, m.open_interest, m.open_positions), (0, 0, 0));
    assert_eq!(m.status, MarketStatus::Settled, "settled once the last position settles");

    assert!(!env.exists(&a));
    assert!(!env.exists(&b));
}

#[test]
fn early_source_close_can_resolve_before_close_time() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("EARLY", 3_600);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
    assert_vault_err(env.resolve(&market, 0, false), VaultError::MarketNotPastClose);
    env.close_market(&market).unwrap();
    env.resolve(&market, 0, false).unwrap();
    let relayer = env.user(0);
    env.settle(&relayer, &p).unwrap();
    assert!(env.usdc(&trader.pubkey()) > 100 * USD);
}

#[test]
fn settle_requires_a_resolved_market() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("SETTLE-EARLY", 3_600);
    let trader = env.user(100 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
    let relayer = env.user(0);
    assert_vault_err(env.settle(&relayer, &p), VaultError::MarketNotResolved);
    env.close_market(&market).unwrap();
    assert_vault_err(env.settle(&relayer, &p), VaultError::MarketNotResolved);
}

#[test]
fn closed_market_freezes_positions() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("FROZEN", 3_600);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
    env.close_market(&market).unwrap();

    let res = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40));
    assert_vault_err(res.map(|_| Default::default()), VaultError::MarketClosed);
    assert_vault_err(env.close(&trader, &p, price(0.45)), VaultError::MarketClosed);
    let ix = env.ix_add_margin(&trader.pubkey(), &p, USD);
    assert_vault_err(env.send(&[ix], &trader, &[]), VaultError::MarketClosed);
    assert_vault_err(env.close_market(&market), VaultError::MarketClosed);
}

#[test]
fn void_returns_everything_paid() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("VOID", 30 * 86_400);
    let trader = env.user(110 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
    env.warp(86_400);
    let ix = env.ix_add_margin(&trader.pubkey(), &p, 10 * USD);
    env.send(&[ix], &trader, &[]).unwrap();
    assert_eq!(env.position_state(&p).holding_fee_paid, usd(0.10));

    env.resolve(&market, 0, true).unwrap();
    let m = env.market_state(&market);
    assert_eq!((m.status, m.winning_outcome), (MarketStatus::Voided, vault::NO_OUTCOME));
    assert_vault_err(env.resolve(&market, 0, false), VaultError::MarketAlreadyResolved);

    let relayer = env.user(0);
    env.settle(&relayer, &p).unwrap();
    assert_eq!(env.usdc(&trader.pubkey()), 110 * USD, "margin, open fee and holding fee refunded");
    assert_eq!(env.pool_state().lp_assets, 100_000 * USD);
}

#[test]
fn settle_recreates_a_missing_owner_token_account() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("NO-ATA", 3_600);
    let alice = env.user(100 * USD);
    let p = env.open(&alice, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();

    let alice_ata = ata(&alice.pubkey(), &env.usdc_mint);
    assert_eq!(env.token_balance(&alice_ata), 0);
    litesvm_token::CloseAccount::new(&mut env.svm, &alice, &alice_ata, &alice.pubkey())
        .send()
        .unwrap();
    assert!(!env.exists(&alice_ata));

    env.warp(3_600);
    env.resolve(&market, 0, false).unwrap();
    let relayer = env.user(0);
    env.settle(&relayer, &p).unwrap();
    assert!(env.exists(&alice_ata), "settle created the ATA");
    assert!(env.usdc(&alice.pubkey()) > 100 * USD);
}

#[test]
fn relayer_settles_in_batches() {
    let mut env = Env::with_pool(1_000_000 * USD);
    let market = env.create_market("BATCH", 3_600);
    let mut positions = vec![];
    for i in 0..6u8 {
        let t = env.user(50 * USD);
        let outcome = i % 2;
        let p = env.open(&t, &market, outcome, 50 * USD, 30_000, price(0.50)).unwrap();
        positions.push(p);
    }
    env.warp(3_600);
    env.resolve(&market, 1, false).unwrap();
    let relayer = Keypair::new();
    env.svm.airdrop(&relayer.pubkey(), 10 * LAMPORTS).unwrap();
    for chunk in positions.chunks(3) {
        let ixs: Vec<_> = chunk.iter().map(|p| env.ix_settle(&relayer.pubkey(), p)).collect();
        env.send(&ixs, &relayer, &[]).unwrap();
    }
    let m = env.market_state(&market);
    assert_eq!((m.open_positions, m.reserved), (0, 0));
    assert_eq!(env.pool_state().open_positions, 0);
}

#[test]
fn settle_refunds_sponsor_even_when_sponsor_settles() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("DUP", 3_600);
    let trader = env.user(100 * USD);
    let sponsor = env.user(0);
    let nonce = env.next_nonce();
    let ixs = env.ixs_open(&sponsor.pubkey(), &trader.pubkey(), &market, nonce, 0, 100 * USD, 20_000, price(0.40), env.now());
    env.send(&ixs, &sponsor, &[&trader]).unwrap();
    let p = Env::position_address(&trader.pubkey(), &market, nonce);
    let rent = env.lamports(&p);
    env.warp(3_600);
    env.resolve(&market, 1, false).unwrap();
    let before = env.lamports(&sponsor.pubkey());
    env.settle(&sponsor, &p).unwrap();
    assert_eq!(env.lamports(&sponsor.pubkey()), before + rent - 5_000);
}

#[test]
fn protocol_fees_go_to_the_treasury() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("FEES", 3_600);
    let trader = env.user(200 * USD);
    let admin = env.admin.insecure_clone();

    let ix = env.ix_collect_fees(&admin.pubkey());
    assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::InvalidAmount);

    let p = env.open(&trader, &market, 0, 200 * USD, 20_000, price(0.40)).unwrap();
    env.close(&trader, &p, price(0.60)).unwrap();
    assert_eq!(env.pool_state().protocol_fees, 6 * USD);

    let rando = env.user(0);
    let ix = env.ix_collect_fees(&rando.pubkey());
    assert_vault_err(env.send(&[ix], &rando, &[]), VaultError::Unauthorized);

    let ix = env.ix_collect_fees(&admin.pubkey());
    env.send(&[ix], &admin, &[]).unwrap();
    assert_eq!(env.token_balance(&env.treasury), 6 * USD);
    assert_eq!(env.pool_state().protocol_fees, 0);
}
