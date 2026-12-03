
use solana_keypair::Keypair;
use solana_signer::Signer;
use vault::error::VaultError;

use crate::common::*;

fn open_err(res: std::result::Result<anchor_lang::prelude::Pubkey, litesvm::types::FailedTransactionMetadata>, e: VaultError) {
    assert_vault_err(res.map(|_| Default::default()), e);
}

#[test]
fn opens_at_each_leverage_up_to_4x() {
    let mut env = Env::with_pool(1_000_000 * USD);
    let market = env.create_market("LEV", 3_600);
    let trader = env.user(10_000 * USD);

    for (lev, notional) in [(10_000u32, 100u64), (20_000, 200), (30_000, 300), (40_000, 400)] {
        let p = env.open(&trader, &market, 0, 100 * USD, lev, price(0.40)).unwrap();
        let pos = env.position_state(&p);
        assert_eq!(pos.notional, notional * USD, "lev {lev}");
        assert_eq!(pos.shares, notional * USD * 1_000_000 / price(0.40));
        assert_eq!(pos.open_fee, notional * USD / 1_000, "0.1% of notional");
        assert_eq!(pos.margin, 100 * USD - pos.open_fee);
        assert_eq!(pos.max_payout, pos.shares * 6 / 10);
        assert_eq!(pos.leverage_bps, lev);
        assert_eq!(pos.owner, trader.pubkey());
        assert_eq!(pos.rent_payer, trader.pubkey());
    }
    let m = env.market_state(&market);
    assert_eq!(m.open_positions, 4);
    assert_eq!(m.open_interest, 1_000 * USD);

    open_err(env.open(&trader, &market, 0, 100 * USD, 40_001, price(0.40)), VaultError::LeverageTooHigh);
    open_err(env.open(&trader, &market, 0, 100 * USD, 9_999, price(0.40)), VaultError::LeverageTooHigh);
}

#[test]
fn worked_example_close_in_profit() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("WORKED", 3_600);
    let trader = env.user(200 * USD);

    let p = env.open(&trader, &market, 0, 200 * USD, 20_000, price(0.40)).unwrap();
    let pos = env.position_state(&p);
    assert_eq!(pos.notional, 400 * USD);
    assert_eq!(pos.shares, 1_000 * SHARE);
    assert_eq!(pos.open_fee, usd(0.40));
    assert_eq!(pos.max_payout, 600 * USD);
    let pool = env.pool_state();
    assert_eq!(pool.reserved, 600 * USD);
    assert_eq!(pool.total_margin, usd(199.60));
    assert_eq!(pool.lp_assets, 100_000 * USD + usd(0.40));

    env.close(&trader, &p, price(0.60)).unwrap();
    assert_eq!(env.usdc(&trader.pubkey()), usd(379.60));
    assert!(!env.exists(&p), "position account is closed");
    let pool = env.pool_state();
    assert_eq!(pool.reserved, 0);
    assert_eq!(pool.total_margin, 0);
    assert_eq!(pool.protocol_fees, 6 * USD);
    assert_eq!(pool.lp_assets, 100_000 * USD + usd(0.40) - 186 * USD);
    assert_eq!(pool.open_positions, 0);
    let m = env.market_state(&market);
    assert_eq!((m.reserved, m.open_interest, m.open_positions), (0, 0, 0));
}

#[test]
fn worked_example_close_in_loss() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("WORKED-LOSS", 3_600);
    let trader = env.user(200 * USD);
    let p = env.open(&trader, &market, 0, 200 * USD, 20_000, price(0.40)).unwrap();
    env.close(&trader, &p, price(0.35)).unwrap();
    assert_eq!(env.usdc(&trader.pubkey()), usd(149.60));
    let pool = env.pool_state();
    assert_eq!(pool.lp_assets, 100_000 * USD + usd(0.40) + 50 * USD);
    assert_eq!(pool.protocol_fees, 0);
}

#[test]
fn no_side_uses_its_own_price() {
    let mut env = Env::with_pool(1_000_000 * USD);
    let market = env.create_market("NO-SIDE", 3_600);
    let trader = env.user(300 * USD);
    let p = env.open(&trader, &market, 1, 300 * USD, 10_000, price(0.30)).unwrap();
    let pos = env.position_state(&p);
    assert_eq!(pos.outcome, 1);
    assert_eq!(pos.shares, 1_000 * SHARE);
    assert_eq!(pos.max_payout, 700 * USD);
    open_err(env.open(&trader, &market, 2, 10 * USD, 10_000, price(0.30)), VaultError::InvalidOutcome);
}

#[test]
fn stale_and_future_prices_are_rejected() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("STALE", 3_600);
    let trader = env.user(1_000 * USD);
    let now = env.now();

    for (ts, ok) in [(now - 31, false), (now - 30, true), (now + 60, true), (now + 61, false)] {
        let nonce = env.next_nonce();
        let ixs = env.ixs_open(&trader.pubkey(), &trader.pubkey(), &market, nonce, 0, 10 * USD, 20_000, price(0.40), ts);
        let res = env.send(&ixs, &trader, &[]);
        if ok {
            res.unwrap();
        } else {
            assert_vault_err(res, VaultError::StalePrice);
        }
    }

    let p = env.open(&trader, &market, 0, 10 * USD, 20_000, price(0.40)).unwrap();
    let ixs = env.ixs_close(&trader.pubkey(), &p, price(0.40), now - 31);
    assert_vault_err(env.send(&ixs, &trader, &[]), VaultError::StalePrice);
}

#[test]
fn price_must_be_inside_zero_and_one() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("BOUNDS", 3_600);
    let trader = env.user(1_000 * USD);
    open_err(env.open(&trader, &market, 0, 10 * USD, 10_000, 0), VaultError::InvalidPrice);
    open_err(env.open(&trader, &market, 0, 10 * USD, 10_000, 1_000_000), VaultError::InvalidPrice);

    let p = env.open(&trader, &market, 0, 10 * USD, 10_000, price(0.98)).unwrap();
    assert_vault_err(env.close(&trader, &p, 1_000_001), VaultError::InvalidPrice);
    env.close(&trader, &p, 1_000_000).unwrap();
}

#[test]
fn per_market_cap_is_enforced() {
    let mut env = Env::with_pool(10_000 * USD);
    let m1 = env.create_market("CAP-1", 3_600);
    let m2 = env.create_market("CAP-2", 3_600);
    let trader = env.user(1_000 * USD);

    open_err(env.open(&trader, &m1, 0, 100 * USD, 40_000, price(0.40)), VaultError::MarketCapExceeded);
    env.open(&trader, &m1, 0, 100 * USD, 20_000, price(0.40)).unwrap();
    open_err(env.open(&trader, &m1, 0, 100 * USD, 20_000, price(0.40)), VaultError::MarketCapExceeded);
    env.open(&trader, &m2, 0, 100 * USD, 20_000, price(0.40)).unwrap();
}

#[test]
fn pool_must_cover_the_full_payout() {
    let mut env = Env::with_pool(100 * USD);
    let admin = env.admin.insecure_clone();
    let mut params = default_params(env.operator.pubkey());
    params.market_cap_bps = 10_000;
    let ix = env.ix_set_config(&admin.pubkey(), params);
    env.send(&[ix], &admin, &[]).unwrap();

    let market = env.create_market("LIQ", 3_600);
    let trader = env.user(1_000 * USD);
    open_err(
        env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)),
        VaultError::InsufficientPoolLiquidity,
    );
    env.open(&trader, &market, 0, 20 * USD, 20_000, price(0.40)).unwrap();
}

#[test]
fn minimum_margin() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("MIN", 3_600);
    let trader = env.user(1_000 * USD);
    open_err(env.open(&trader, &market, 0, usd(0.99), 20_000, price(0.40)), VaultError::MarginTooLow);
    env.open(&trader, &market, 0, USD, 20_000, price(0.40)).unwrap();
}

#[test]
fn only_the_price_signer_can_sign_prices() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("AUTH", 3_600);
    let trader = env.user(1_000 * USD);
    let fake_signer = Keypair::new();
    let nonce = env.next_nonce();
    let q = env.open_quote(&trader.pubkey(), &market, nonce, 0, price(0.40), 20 * USD, env.now());
    let open = env.ix_open(&trader.pubkey(), &trader.pubkey(), &market, nonce, 0, 10 * USD, 20_000, q.price, q.price_ts, q.max_size, q.expiry);
    assert_vault_err(env.send(&[Env::ix_quote(&fake_signer, &q), open], &trader, &[]), VaultError::QuoteWrongSigner);

    let p = env.open(&trader, &market, 0, 10 * USD, 20_000, price(0.40)).unwrap();
    let q = env.close_quote(&trader.pubkey(), &p, price(0.99), env.now());
    let close = env.ix_close(&trader.pubkey(), &p, q.price, q.price_ts, q.max_size, q.expiry);
    assert_vault_err(env.send(&[Env::ix_quote(&fake_signer, &q), close], &trader, &[]), VaultError::QuoteWrongSigner);
}

#[test]
fn only_the_owner_can_close() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("OWNER", 3_600);
    let alice = env.user(1_000 * USD);
    let bob = env.user(0);
    let p = env.open(&alice, &market, 0, 10 * USD, 20_000, price(0.40)).unwrap();
    let ixs = env.ixs_close(&bob.pubkey(), &p, price(0.40), env.now());
    assert_vault_err(env.send(&ixs, &bob, &[]), VaultError::Unauthorized);
    let ix = env.ix_add_margin(&bob.pubkey(), &p, USD);
    assert_vault_err(env.send(&[ix], &bob, &[]), VaultError::Unauthorized);
}

#[test]
fn close_time_stops_new_positions_but_not_closes() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("CLOSE-TS", 100);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 10 * USD, 20_000, price(0.40)).unwrap();
    env.warp(100);
    open_err(env.open(&trader, &market, 0, 10 * USD, 20_000, price(0.40)), VaultError::MarketClosed);
    env.close(&trader, &p, price(0.45)).unwrap();
}

#[test]
fn holding_fee_accrues_and_is_crystallised_on_top_up() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("HOLD", 30 * 86_400);
    let trader = env.user(1_000 * USD);
    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();

    env.warp(2 * 86_400);
    let ix = env.ix_add_margin(&trader.pubkey(), &p, 10 * USD);
    env.send(&[ix], &trader, &[]).unwrap();
    let pos = env.position_state(&p);
    assert_eq!(pos.holding_fee_paid, usd(0.20));
    assert_eq!(pos.margin, usd(99.80) - usd(0.20) + 10 * USD);
    assert_eq!(pos.margin_added, 10 * USD);
    assert_eq!(pos.last_fee_ts, env.now());
    assert_eq!(env.pool_state().lp_assets, 100_000 * USD + usd(0.20) + usd(0.20));

    env.warp(86_400);
    let before = env.usdc(&trader.pubkey());
    env.close(&trader, &p, price(0.40)).unwrap();
    assert_eq!(env.usdc(&trader.pubkey()) - before, usd(109.60) - usd(0.10));

    let p2 = env.open(&trader, &market, 0, 10 * USD, 20_000, price(0.40)).unwrap();
    let ix = env.ix_add_margin(&trader.pubkey(), &p2, 0);
    assert_vault_err(env.send(&[ix], &trader, &[]), VaultError::InvalidAmount);
}

#[test]
fn sponsored_rent_is_refunded_to_the_sponsor() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("SPONSOR", 3_600);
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
    let ixs = env.ixs_open(&sponsor.pubkey(), &burner.pubkey(), &market, nonce, 0, 100 * USD, 20_000, price(0.40), env.now());
    env.send(&ixs, &sponsor, &[&burner]).unwrap();
    let p = Env::position_address(&burner.pubkey(), &market, nonce);
    assert_eq!(env.position_state(&p).rent_payer, sponsor.pubkey());
    let rent = env.lamports(&p);
    let sponsor_before = env.lamports(&sponsor.pubkey());

    let ixs = env.ixs_close(&burner.pubkey(), &p, price(0.40), env.now());
    let fee = 5_000 * 3;
    env.send(&ixs, &sponsor, &[&burner]).unwrap();
    assert_eq!(env.lamports(&sponsor.pubkey()), sponsor_before + rent - fee);
    assert_eq!(env.lamports(&burner.pubkey()), 0);
}
