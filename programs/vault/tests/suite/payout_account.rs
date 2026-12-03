use anchor_lang::prelude::Pubkey;
use anchor_spl::token::TokenAccount;
use litesvm_token::{spl_token::instruction::AuthorityType, CloseAccount, SetAuthority};
use solana_keypair::Keypair;
use solana_signer::Signer;

use crate::common::*;

const DAY: i64 = 86_400;

fn usdc_account(env: &Env, owner: &Keypair) -> Pubkey {
    ata(&owner.pubkey(), &env.usdc_mint)
}

fn hand_away(env: &mut Env, owner: &Keypair) -> Pubkey {
    let account = usdc_account(env, owner);
    let other = Keypair::new().pubkey();
    SetAuthority::new(&mut env.svm, owner, &account, AuthorityType::AccountOwner)
        .new_authority(&other)
        .send()
        .unwrap();
    assert_eq!(env.fetch::<TokenAccount>(&account).owner, other);
    other
}

fn settle_yes(env: &mut Env, market: &Pubkey, positions: &[Pubkey]) {
    env.warp(3_600);
    env.close_market(market).unwrap();
    env.resolve(market, 0, false).unwrap();
    let settler = env.user(0);
    for p in positions {
        env.settle(&settler, p).unwrap();
    }
}

#[test]
fn liquidation_completes_after_the_owner_hands_their_usdc_account_away() {
    let mut env = Env::with_pool_and(100_000 * USD, phase1_params);
    let market = env.create_market("HANDOFF-LIQ", 3_600);
    let (control, trader) = (env.user(100 * USD), env.user(100 * USD));
    let kept = env.open(&control, &market, 1, 100 * USD, 20_000, 348_025).unwrap();
    let handed = env.open(&trader, &market, 1, 100 * USD, 20_000, 348_025).unwrap();
    let other = hand_away(&mut env, &trader);

    env.liquidate(&kept, 183_350).unwrap();
    env.liquidate(&handed, 183_350).unwrap();

    assert!(!env.exists(&kept) && !env.exists(&handed), "both are liquidated in full");
    let returned = env.usdc(&control.pubkey());
    assert!(returned > 0, "a full liquidation returns part of the equity");
    let account = env.fetch::<TokenAccount>(&usdc_account(&env, &trader));
    assert_eq!(account.owner, other, "the account stays with the key it was handed to");
    assert_eq!(account.amount, returned, "it receives exactly what the control receives");
    env.assert_invariant();
}

#[test]
fn settlement_pays_a_usdc_account_its_owner_handed_away() {
    let mut env = Env::with_pool_and(100_000 * USD, phase1_params);
    let market = env.create_market("HANDOFF-SETTLE", 3_600);
    let (control, trader) = (env.user(50 * USD), env.user(50 * USD));
    let kept = env.open(&control, &market, 0, 50 * USD, 10_000, 650_000).unwrap();
    let handed = env.open(&trader, &market, 0, 50 * USD, 10_000, 650_000).unwrap();
    let other = hand_away(&mut env, &trader);

    settle_yes(&mut env, &market, &[kept, handed]);

    assert!(!env.exists(&handed));
    let paid = env.usdc(&control.pubkey());
    assert!(paid > 50 * USD, "a winning share pays 1");
    let account = env.fetch::<TokenAccount>(&usdc_account(&env, &trader));
    assert_eq!((account.owner, account.amount), (other, paid));
    assert_eq!((env.pool_state().reserved, env.pool_state().open_positions), (0, 0), "nothing stays locked in the pool");
    env.assert_invariant();
}

#[test]
fn closing_processing_completes_after_the_owner_hands_their_usdc_account_away() {
    let mut env = Env::with_pool_and(100_000 * USD, phase1_params);
    let market = env.create_market_reduce_only("HANDOFF-CLOSE", 2 * DAY, DAY);
    let (control, trader) = (env.user(50 * USD), env.user(50 * USD));
    let kept = env.open(&control, &market, 0, 50 * USD, 20_000, 631_427).unwrap();
    let handed = env.open(&trader, &market, 0, 50 * USD, 20_000, 631_427).unwrap();
    let other = hand_away(&mut env, &trader);

    env.warp(DAY);
    env.freeze_closing(&market, [407_619, 592_381]).unwrap();
    let operator = env.operator.insecure_clone();
    env.process_closing(&operator, &kept).unwrap();
    env.process_closing(&operator, &handed).unwrap();

    assert_eq!(env.market_state(&market).at_risk_positions, 0);
    assert_eq!(env.exists(&handed), env.exists(&kept));
    let account = env.fetch::<TokenAccount>(&usdc_account(&env, &trader));
    assert_eq!((account.owner, account.amount), (other, env.usdc(&control.pubkey())));
    env.assert_invariant();
}

#[test]
fn a_closed_usdc_account_is_created_again_for_a_payout() {
    let mut env = Env::with_pool_and(100_000 * USD, phase1_params);
    let market = env.create_market("HANDOFF-CLOSED", 3_600);
    let trader = env.user(50 * USD);
    let p = env.open(&trader, &market, 0, 50 * USD, 10_000, 650_000).unwrap();
    let account = usdc_account(&env, &trader);
    assert_eq!(env.usdc(&trader.pubkey()), 0);
    CloseAccount::new(&mut env.svm, &trader, &account, &trader.pubkey()).send().unwrap();
    assert!(!env.exists(&account));

    settle_yes(&mut env, &market, &[p]);

    let held = env.fetch::<TokenAccount>(&account);
    assert_eq!(held.owner, trader.pubkey());
    assert!(held.amount > 50 * USD);
    env.assert_invariant();
}
