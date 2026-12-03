
use anchor_lang::prelude::Pubkey;
use litesvm::types::FailedTransactionMetadata;
use solana_keypair::Keypair;
use solana_signer::Signer;
use vault::{error::VaultError, quote::PriceQuote, ConfigParams};

use crate::common::*;

type Res = std::result::Result<litesvm::types::TransactionMetadata, FailedTransactionMetadata>;

fn failed_at(res: Res, index: u8) {
    let err = format!("{:?}", res.expect_err("expected a failure").err);
    assert!(err.starts_with(&format!("InstructionError({index},")), "{err}");
}

fn setup(id: &str) -> (Env, Pubkey, Keypair, u64, PriceQuote) {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market(id, 3_600);
    let trader = env.user(1_000 * USD);
    let nonce = env.next_nonce();
    let q = env.open_quote(&trader.pubkey(), &market, nonce, 0, price(0.40), 200 * USD, env.now());
    (env, market, trader, nonce, q)
}

fn open_ix(env: &Env, trader: &Keypair, market: &Pubkey, nonce: u64, outcome: u8, margin: u64, lev: u32, q: &PriceQuote) -> anchor_lang::solana_program::instruction::Instruction {
    env.ix_open(&trader.pubkey(), &trader.pubkey(), market, nonce, outcome, margin, lev, q.price, q.price_ts, q.max_size, q.expiry)
}

#[test]
fn a_trade_opens_and_closes_with_only_the_traders_signature() {
    let (mut env, market, trader, nonce, q) = setup("SIG-OK");
    let ixs = [Env::ix_quote(&env.price_signer, &q), open_ix(&env, &trader, &market, nonce, 0, 100 * USD, 20_000, &q)];
    let operator = env.operator.pubkey();
    assert!(ixs.iter().all(|ix| ix.accounts.iter().all(|a| a.pubkey != operator)));
    env.send(&ixs, &trader, &[]).unwrap();
    let p = Env::position_address(&trader.pubkey(), &market, nonce);
    assert_eq!(env.position_state(&p).entry_price, price(0.40));

    let ixs = env.ixs_close(&trader.pubkey(), &p, price(0.42), env.now());
    assert!(ixs.iter().all(|ix| ix.accounts.iter().all(|a| a.pubkey != operator)));
    env.send(&ixs, &trader, &[]).unwrap();
    assert!(!env.exists(&p));
}

#[test]
fn a_forged_signature_is_rejected() {
    let (mut env, market, trader, nonce, q) = setup("SIG-FORGED");
    let message = q.message().unwrap();
    let open = open_ix(&env, &trader, &market, nonce, 0, 100 * USD, 20_000, &q);

    let mut forged = Env::ix_quote(&env.price_signer, &q);
    let fake = Keypair::new().sign_message(&message);
    forged.data[48..112].copy_from_slice(fake.as_ref());
    failed_at(env.send(&[forged, open.clone()], &trader, &[]), 0);

    let other = Env::ix_quote(&Keypair::new(), &q);
    assert_vault_err(env.send(&[other, open.clone()], &trader, &[]), VaultError::QuoteWrongSigner);

    let cheaper = PriceQuote { price: price(0.30), ..q };
    let signed = Env::ix_quote(&env.price_signer, &cheaper);
    assert_vault_err(env.send(&[signed, open], &trader, &[]), VaultError::QuoteMismatch);
    assert!(!env.exists(&Env::position_address(&trader.pubkey(), &market, nonce)));
}

#[test]
fn a_quote_signed_by_the_old_operator_key_is_rejected() {
    let (mut env, market, trader, nonce, q) = setup("SIG-OPERATOR");
    let operator = env.operator.insecure_clone();
    let ixs = [Env::ix_quote(&operator, &q), open_ix(&env, &trader, &market, nonce, 0, 100 * USD, 20_000, &q)];
    assert_vault_err(env.send(&ixs, &trader, &[]), VaultError::QuoteWrongSigner);
}

#[test]
fn an_expired_quote_is_rejected() {
    let (mut env, market, trader, nonce, q) = setup("SIG-EXPIRED");
    let ixs = [Env::ix_quote(&env.price_signer, &q), open_ix(&env, &trader, &market, nonce, 0, 100 * USD, 20_000, &q)];
    env.warp(QUOTE_TTL + 1);
    assert_vault_err(env.send(&ixs, &trader, &[]), VaultError::QuoteExpired);

    let p = env.open(&trader, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
    let ixs = env.ixs_close(&trader.pubkey(), &p, price(0.40), env.now());
    env.warp(QUOTE_TTL + 1);
    assert_vault_err(env.send(&ixs, &trader, &[]), VaultError::QuoteExpired);
}

#[test]
fn a_reused_quote_is_rejected() {
    let (mut env, market, trader, nonce, q) = setup("SIG-REUSE");
    let ixs = [Env::ix_quote(&env.price_signer, &q), open_ix(&env, &trader, &market, nonce, 0, 100 * USD, 20_000, &q)];
    env.send(&ixs, &trader, &[]).unwrap();
    let p = Env::position_address(&trader.pubkey(), &market, nonce);

    assert!(env.send(&ixs, &trader, &[]).is_err());

    let close = env.ixs_close(&trader.pubkey(), &p, price(0.40), env.now());
    env.send(&close, &trader, &[]).unwrap();
    assert_vault_err(env.send(&ixs, &trader, &[]), VaultError::NonceReused);

    assert!(env.send(&close, &trader, &[]).is_err());
}

#[test]
fn a_quote_for_another_trader_is_rejected() {
    let (mut env, market, alice, nonce, q) = setup("SIG-TRADER");
    let bob = env.user(1_000 * USD);
    let ixs = [Env::ix_quote(&env.price_signer, &q), open_ix(&env, &bob, &market, nonce, 0, 100 * USD, 20_000, &q)];
    assert_vault_err(env.send(&ixs, &bob, &[]), VaultError::QuoteMismatch);

    let pb = env.open(&bob, &market, 0, 100 * USD, 20_000, price(0.40)).unwrap();
    let qa = env.close_quote(&alice.pubkey(), &pb, price(0.40), env.now());
    let close = env.ix_close(&bob.pubkey(), &pb, qa.price, qa.price_ts, qa.max_size, qa.expiry);
    assert_vault_err(env.send(&[Env::ix_quote(&env.price_signer, &qa), close], &bob, &[]), VaultError::QuoteMismatch);
}

#[test]
fn a_quote_for_another_market_or_side_is_rejected() {
    let (mut env, market, trader, nonce, q) = setup("SIG-MARKET");
    let other = env.create_market("SIG-MARKET-2", 3_600);
    let quote = Env::ix_quote(&env.price_signer, &q);
    let ixs = [quote.clone(), open_ix(&env, &trader, &other, nonce, 0, 100 * USD, 20_000, &q)];
    assert_vault_err(env.send(&ixs, &trader, &[]), VaultError::QuoteMismatch);
    let ixs = [quote, open_ix(&env, &trader, &market, nonce, 1, 100 * USD, 20_000, &q)];
    assert_vault_err(env.send(&ixs, &trader, &[]), VaultError::QuoteMismatch);
}

#[test]
fn a_trade_larger_than_the_quote_is_rejected() {
    let (mut env, market, trader, nonce, q) = setup("SIG-SIZE");
    let quote = Env::ix_quote(&env.price_signer, &q);
    let ixs = [quote.clone(), open_ix(&env, &trader, &market, nonce, 0, 100 * USD, 40_000, &q)];
    assert_vault_err(env.send(&ixs, &trader, &[]), VaultError::QuoteSizeExceeded);
    let ixs = [quote, open_ix(&env, &trader, &market, nonce, 0, 100 * USD, 20_000, &q)];
    env.send(&ixs, &trader, &[]).unwrap();

    let p = Env::position_address(&trader.pubkey(), &market, nonce);
    let mut qc = env.close_quote(&trader.pubkey(), &p, price(0.40), env.now());
    qc.max_size -= 1;
    let close = env.ix_close(&trader.pubkey(), &p, qc.price, qc.price_ts, qc.max_size, qc.expiry);
    assert_vault_err(env.send(&[Env::ix_quote(&env.price_signer, &qc), close], &trader, &[]), VaultError::QuoteSizeExceeded);
}

#[test]
fn a_quote_for_another_deployment_is_rejected() {
    let (mut env, market, trader, nonce, q) = setup("SIG-PROGRAM");
    let elsewhere = PriceQuote { program: Pubkey::new_unique(), ..q };
    let ixs = [Env::ix_quote(&env.price_signer, &elsewhere), open_ix(&env, &trader, &market, nonce, 0, 100 * USD, 20_000, &q)];
    assert_vault_err(env.send(&ixs, &trader, &[]), VaultError::QuoteMismatch);
}

#[test]
fn the_quote_check_must_come_just_before_and_reference_itself() {
    let (mut env, market, trader, nonce, q) = setup("SIG-PLACE");
    let quote = Env::ix_quote(&env.price_signer, &q);
    let open = open_ix(&env, &trader, &market, nonce, 0, 100 * USD, 20_000, &q);
    assert_vault_err(env.send(&[open.clone()], &trader, &[]), VaultError::QuoteMissing);
    assert_vault_err(env.send(&[open.clone(), quote.clone()], &trader, &[]), VaultError::QuoteMissing);
    let mut by_number = quote;
    for at in [4, 8, 14] {
        by_number.data[at..at + 2].copy_from_slice(&0u16.to_le_bytes());
    }
    assert_vault_err(env.send(&[by_number, open], &trader, &[]), VaultError::QuoteMalformed);
}

#[test]
fn the_price_signer_is_a_key_of_its_own() {
    let mut env = Env::new();
    let admin = env.admin.insecure_clone();
    let good = default_params(env.operator.pubkey());
    for bad in [
        ConfigParams { price_signer: env.operator.pubkey(), ..good.clone() },
        ConfigParams { price_signer: Pubkey::default(), ..good.clone() },
    ] {
        let ix = env.ix_set_config(&admin.pubkey(), bad);
        assert_vault_err(env.send(&[ix], &admin, &[]), VaultError::InvalidConfig);
    }
    let next = Keypair::new();
    let ix = env.ix_set_config(&admin.pubkey(), ConfigParams { price_signer: next.pubkey(), ..good });
    env.send(&[ix], &admin, &[]).unwrap();
    assert_eq!(env.config_state().price_signer, next.pubkey());
}
