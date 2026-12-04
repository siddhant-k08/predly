
use anchor_lang::{solana_program::instruction::Instruction, InstructionData, ToAccountMetas};
use solana_keypair::Keypair;
use solana_signer::Signer;
use vault::{error::VaultError, instructions::market::market_id_for, SOURCE_MANUAL};

use crate::common::*;

#[test]
fn initialize_requires_upgrade_authority() {
    let mut env = Env::uninitialized();
    let impostor = Keypair::new();
    env.svm.airdrop(&impostor.pubkey(), 10 * LAMPORTS).unwrap();
    let ix = env.ix_initialize(&impostor.pubkey(), default_params(env.operator.pubkey()));
    assert_vault_err(env.send(&[ix], &impostor, &[]), VaultError::Unauthorized);

    let admin = env.admin.insecure_clone();
    let ix = env.ix_initialize(&admin.pubkey(), default_params(env.operator.pubkey()));
    env.send(&[ix], &admin, &[]).unwrap();

    let config = env.config_state();
    assert_eq!(config.admin, admin.pubkey());
    assert_eq!(config.operator, env.operator.pubkey());
    assert_eq!(config.usdc_mint, env.usdc_mint);
    assert_eq!(config.treasury, env.treasury);
    assert_eq!(config.max_leverage_bps, 40_000);
    assert_eq!(config.maint_margin_bps, 2_000);
    assert!(!config.paused);
    let pool = env.pool_state();
    assert_eq!(pool.vault, env.vault);
    assert_eq!(pool.lp_mint, env.lp_mint);
    assert_eq!(pool.lp_assets, 0);

    let ix = env.ix_initialize(&admin.pubkey(), default_params(env.operator.pubkey()));
    assert!(env.send(&[ix], &admin, &[]).is_err());
}

#[test]
fn initialize_rejects_bad_params() {
    let mut env = Env::uninitialized();
    let admin = env.admin.insecure_clone();
    let mut bad = default_params(env.operator.pubkey());
    bad.maint_margin_bps = bad.entry_margin_bps;
    let ix = env.ix_initialize(&admin.pubkey(), bad);
    assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::InvalidConfig);

    let mut bad = default_params(env.operator.pubkey());
    bad.max_leverage_bps = 9_999;
    let ix = env.ix_initialize(&admin.pubkey(), bad);
    assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::InvalidConfig);

    let mut bad = default_params(env.operator.pubkey());
    bad.max_price_age_secs = 1;
    let ix = env.ix_initialize(&admin.pubkey(), bad);
    assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::InvalidConfig);
}

#[test]
fn set_config_is_admin_only_and_bounded() {
    let mut env = Env::new();
    let admin = env.admin.insecure_clone();
    let operator = env.operator.insecure_clone();

    let mut params = default_params(operator.pubkey());
    params.holding_fee_bps_per_day = 7;
    let ix = env.ix_set_config(&operator.pubkey(), params.clone());
    assert_vault_err(env.send(&[ix], &operator, &[]), VaultError::Unauthorized);

    let mut bad = params.clone();
    bad.open_fee_bps = 501;
    let ix = env.ix_set_config(&admin.pubkey(), bad);
    assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::InvalidConfig);

    let ix = env.ix_set_config(&admin.pubkey(), params);
    env.send(&[ix], &admin, &[]).unwrap();
    assert_eq!(env.config_state().holding_fee_bps_per_day, 7);
}

#[test]
fn pause_blocks_new_positions_only() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("PAUSE-TEST", 3_600);
    let trader = env.user(1_000 * USD);
    let position = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();

    let rando = env.user(0);
    let ix = env.ix_set_paused(&rando.pubkey(), true);
    assert_vault_err(env.send(&[ix], &rando, &[]), VaultError::Unauthorized);

    let operator = env.operator.insecure_clone();
    let ix = env.ix_set_paused(&operator.pubkey(), true);
    env.send(&[ix], &operator, &[]).unwrap();
    assert!(env.config_state().paused);

    let res = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40));
    assert_vault_err(res.map(|_| Default::default()), VaultError::Paused);

    env.close(&trader, &position, price(0.41)).unwrap();
    let lp = env.user(1_000 * USD);
    env.lp_deposit(&lp, 1_000 * USD).unwrap();

    let admin = env.admin.insecure_clone();
    let ix = env.ix_set_paused(&admin.pubkey(), false);
    env.send(&[ix], &admin, &[]).unwrap();
    env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
}

#[test]
fn faucet_daily_limit_per_wallet() {
    let mut env = Env::new();
    let user = Keypair::new();
    env.svm.airdrop(&user.pubkey(), 10 * LAMPORTS).unwrap();

    let ix = env.ix_faucet(&user.pubkey(), &user.pubkey(), 600 * USD);
    env.send(&[ix], &user, &[]).unwrap();
    let ix = env.ix_faucet(&user.pubkey(), &user.pubkey(), 400 * USD);
    env.send(&[ix], &user, &[]).unwrap();
    assert_eq!(env.usdc(&user.pubkey()), 1_000 * USD);

    let ix = env.ix_faucet(&user.pubkey(), &user.pubkey(), 1);
    assert_vault_err(env.send(&[ix], &user, &[]), VaultError::FaucetLimitExceeded);

    env.warp(86_400);
    let ix = env.ix_faucet(&user.pubkey(), &user.pubkey(), 1_000 * USD);
    env.send(&[ix], &user, &[]).unwrap();
    assert_eq!(env.usdc(&user.pubkey()), 2_000 * USD);

    let ix = env.ix_faucet(&user.pubkey(), &user.pubkey(), 0);
    assert_vault_err(env.send(&[ix], &user, &[]), VaultError::InvalidAmount);
}

#[test]
fn faucet_can_be_sponsored_for_a_burner_wallet() {
    let mut env = Env::new();
    let burner = Keypair::new();
    let sponsor = env.operator.insecure_clone();
    let before = env.lamports(&sponsor.pubkey());
    let ix = env.ix_faucet(&sponsor.pubkey(), &burner.pubkey(), 1_000 * USD);
    env.send(&[ix], &sponsor, &[&burner]).unwrap();
    assert_eq!(env.usdc(&burner.pubkey()), 1_000 * USD);
    assert_eq!(env.lamports(&burner.pubkey()), 0);
    assert!(env.lamports(&sponsor.pubkey()) < before);
}

#[test]
fn admin_mint_is_admin_only() {
    let mut env = Env::new();
    let user = env.user(0);
    let dest = ata(&user.pubkey(), &env.usdc_mint);
    let ix = env.ix_admin_mint(&user.pubkey(), &dest, 5 * USD);
    assert_vault_err(env.send(&[ix], &user, &[]), VaultError::Unauthorized);
    let admin = env.admin.insecure_clone();
    let ix = env.ix_admin_mint(&admin.pubkey(), &dest, 5 * USD);
    env.send(&[ix], &admin, &[]).unwrap();
    assert_eq!(env.usdc(&user.pubkey()), 5 * USD);
}

#[test]
fn create_market_checks() {
    let mut env = Env::new();
    let operator = env.operator.insecure_clone();
    let now = env.now();

    let rando = env.user(0);
    let ix = env.ix_create_market(&rando.pubkey(), "MKT-1", now + 100);
    assert_vault_err(env.send(&[ix], &rando, &[]), VaultError::Unauthorized);

    let ix = env.ix_create_market(&operator.pubkey(), "MKT-1", now);
    assert_vault_err(env.send(&[ix], &operator, &[]), VaultError::CloseTimeInPast);

    let good = Env::market_address("MKT-1");
    let ix = Instruction::new_with_bytes(
        vault::ID,
        &vault::instruction::CreateMarket {
            market_id: market_id_for(SOURCE_MANUAL, "MKT-1"),
            source: SOURCE_MANUAL,
            source_id: "MKT-WRONG".to_string(),
            close_ts: now + 100,
            reduce_only_ts: now + 100,
            risk_tier: 0,
        }
        .data(),
        vault::accounts::CreateMarket {
            operator: operator.pubkey(),
            config: env.config,
            market: good,
            system_program: anchor_lang::system_program::ID,
        }
        .to_account_metas(None),
    );
    assert_vault_err(env.send(&[ix], &operator, &[]), VaultError::InvalidMarketId);

    let ix = env.ix_create_market(&operator.pubkey(), "MKT-1", now + 100);
    env.send(&[ix], &operator, &[]).unwrap();
    let m = env.market_state(&good);
    assert_eq!(m.source_id, "MKT-1");
    assert_eq!(m.status, vault::MarketStatus::Active);
    assert_eq!(m.outcome_count, 2);
    assert_eq!(m.winning_outcome, vault::NO_OUTCOME);

    let ix = env.ix_create_market(&operator.pubkey(), "MKT-1", now + 200);
    assert!(env.send(&[ix], &operator, &[]).is_err());
}
