use solana_signer::Signer;
use vault::error::VaultError;

use crate::common::*;

fn with_range(env: &mut Env, lo: u32, hi: u32) -> TxResult {
    let admin = env.admin.insecure_clone();
    let mut params = default_params(env.operator.pubkey());
    params.min_open_price = lo;
    params.max_open_price = hi;
    let ix = env.ix_set_config(&admin.pubkey(), params);
    env.send(&[ix], &admin, &[])
}

fn open_err(res: std::result::Result<anchor_lang::prelude::Pubkey, litesvm::types::FailedTransactionMetadata>, e: VaultError) {
    assert_vault_err(res.map(|_| Default::default()), e);
}

#[test]
fn the_program_refuses_opens_outside_the_configured_range_but_lets_them_close() {
    let mut env = Env::with_pool(100_000 * USD);
    let market = env.create_market("RANGE", 7_200);
    let trader = env.user(1_000 * USD);
    let cheap = env.open(&trader, &market, 0, 10 * USD, 10_000, price(0.015)).unwrap();
    with_range(&mut env, 20_000, 980_000).unwrap();
    open_err(env.open(&trader, &market, 0, 10 * USD, 10_000, price(0.015)), VaultError::OpenPriceOutOfRange);
    open_err(env.open(&trader, &market, 1, 10 * USD, 10_000, price(0.985)), VaultError::OpenPriceOutOfRange);
    env.open(&trader, &market, 0, 10 * USD, 10_000, price(0.02)).unwrap();
    env.open(&trader, &market, 1, 10 * USD, 10_000, price(0.98)).unwrap();
    env.close(&trader, &cheap, price(0.01)).unwrap();
}

#[test]
fn the_range_is_off_at_zero_and_must_be_sensible_when_set() {
    let mut env = Env::with_pool(100_000 * USD);
    assert_eq!((env.config_state().min_open_price, env.config_state().max_open_price), (0, 0));
    for (lo, hi) in [(0, 980_000), (20_000, 0), (500_000, 500_000), (20_000, 1_000_000), (600_000, 400_000)] {
        assert_vault_err(with_range(&mut env, lo, hi), VaultError::InvalidConfig);
    }
    with_range(&mut env, 20_000, 980_000).unwrap();
    with_range(&mut env, 0, 0).unwrap();
}
