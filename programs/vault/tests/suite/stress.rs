use anchor_lang::prelude::Pubkey;
use solana_keypair::Keypair;
use solana_signer::Signer;
use vault::{math, ConfigParams, MarketStatus, PRICE_SCALE};

use crate::common::*;

struct Scenario {
    id: &'static str,
    what: &'static str,
    winner: u8,
    closing_snapshot: bool,
    lp_exit: bool,
    params: fn(Pubkey) -> ConfigParams,
}

struct LossPath {
    winners: usize,
    paid_in_full: usize,
    winners_profit: u64,
    losers_margin: u64,
    insurance_change: i128,
    pool_change: i128,
    lp_withdrawn: u64,
}

fn run(s: &Scenario) -> LossPath {
    let mut env = Env::with_pool_and(if s.lp_exit { 1_000 * USD } else { 1_000_000 * USD }, s.params);
    let exiting_lp = env.user(1_000_000 * USD);
    if s.lp_exit {
        env.lp_deposit(&exiting_lp, 1_000_000 * USD).unwrap();
    }
    let market = env.create_market(s.id, 2 * 86_400);
    let mut book: Vec<(Keypair, Pubkey, u8)> = Vec::new();
    for outcome in [0u8, 1] {
        for lev in [10_000u32, 20_000, 30_000, 40_000] {
            let t = env.user(100 * USD);
            let p = env.open(&t, &market, outcome, 100 * USD, lev, price(0.50)).unwrap();
            book.push((t, p, outcome));
        }
    }

    env.warp(2 * 86_400);
    if s.closing_snapshot {
        env.freeze_closing(&market, [price(0.50), price(0.50)]).unwrap();
        let operator = env.operator.insecure_clone();
        for (_, p, _) in &book {
            if env.position_state(p).needs_closing().unwrap() {
                env.process_closing(&operator, p).unwrap();
            }
        }
    }
    env.close_market(&market).unwrap();

    let mut lp_withdrawn = 0;
    if s.lp_exit {
        let pool = env.pool_state();
        let free = pool.lp_assets - pool.reserved;
        let price_now = env.book_lp_price();
        let shares = math::lp_shares_at_price(free, price_now).unwrap().min(env.lp_shares(&exiting_lp.pubkey()));
        let before = env.usdc(&exiting_lp.pubkey());
        env.lp_withdraw(&exiting_lp, shares).unwrap();
        lp_withdrawn = env.usdc(&exiting_lp.pubkey()) - before;
        let pool = env.pool_state();
        assert!(pool.lp_assets >= pool.reserved, "reserves stay covered after LPs leave");
        assert!(pool.lp_assets - pool.reserved < 1_100 * USD, "{}: only the seed LP's share stays free: {:?}", s.id, pool);
    }

    let before = env.pool_state();
    env.resolve(&market, s.winner, false).unwrap();
    let resolved_ts = env.market_state(&market).resolved_ts;
    let cfg = env.config_state();
    let relayer = env.user(0);
    let mut path = LossPath { winners: 0, paid_in_full: 0, winners_profit: 0, losers_margin: 0, insurance_change: 0, pool_change: 0, lp_withdrawn };
    for (t, p, outcome) in &book {
        let pos = env.position_state(p);
        let fee = math::holding_fee(pos.notional, cfg.holding_fee_bps_per_day, pos.last_fee_ts, resolved_ts).unwrap();
        let won = *outcome == s.winner;
        let c = math::close_amounts(pos.margin, pos.shares, pos.entry_price, if won { PRICE_SCALE } else { 0 }, fee, cfg.profit_fee_bps, cfg.protocol_share_bps).unwrap();
        let had = env.usdc(&t.pubkey());
        env.settle(&relayer, p).unwrap();
        let got = env.usdc(&t.pubkey()) - had;
        if won {
            path.winners += 1;
            assert_eq!(got, c.to_trader, "{}: winner {p} paid in full", s.id);
            if got == c.to_trader {
                path.paid_in_full += 1;
            }
            path.winners_profit += c.to_trader.saturating_sub(pos.margin);
        } else {
            assert_eq!(got, c.to_trader, "{}: loser {p} gets what is left of its margin", s.id);
            path.losers_margin += pos.margin - c.to_trader;
        }
    }
    let after = env.pool_state();
    assert_eq!(env.market_state(&market).status, MarketStatus::Settled);
    assert_eq!((after.reserved, after.total_margin, after.open_positions), (0, 0, 0));
    path.insurance_change = after.insurance as i128 - before.insurance as i128;
    path.pool_change = after.lp_assets as i128 - before.lp_assets as i128;
    println!(
        "| {} | {} | {}/{} | {:.2} | {:.2} | {:+.2} | {:+.2} | {:.2} |",
        s.id,
        s.what,
        path.paid_in_full,
        path.winners,
        path.winners_profit as f64 / 1e6,
        path.losers_margin as f64 / 1e6,
        path.insurance_change as f64 / 1e6,
        path.pool_change as f64 / 1e6,
        path.lp_withdrawn as f64 / 1e6,
    );
    path
}

#[test]
fn every_winner_is_paid_in_full_under_stress_and_each_loss_path_is_logged() {
    let scenarios = [
        Scenario { id: "STRESS-NORMAL", what: "closing snapshot and cut to 1x, then YES; one LP leaves first", winner: 0, closing_snapshot: true, lp_exit: true, params: insurance_params },
        Scenario { id: "STRESS-STALE-YES", what: "source stale, jump to 1 with leverage intact (result before any closing snapshot)", winner: 0, closing_snapshot: false, lp_exit: false, params: insurance_params },
        Scenario { id: "STRESS-STALE-NO-EMPTY-FUND", what: "source stale, jump to 0, first-loss fund empty", winner: 1, closing_snapshot: false, lp_exit: false, params: default_params },
        Scenario { id: "STRESS-LPS-EXIT", what: "LPs drain all free liquidity, then a stale jump to 1, fund empty", winner: 0, closing_snapshot: false, lp_exit: true, params: default_params },
    ];
    println!("| scenario | what happens | winners paid | winners' profit $ | losers' margin $ | first-loss fund $ | pool $ | LP withdrawn $ |");
    println!("| --- | --- | --- | --- | --- | --- | --- | --- |");
    for s in &scenarios {
        let p = run(s);
        assert_eq!(p.paid_in_full, p.winners, "{}", s.id);
        assert_eq!(p.winners, 4);
        if !s.closing_snapshot {
            assert!(p.pool_change < 0 || p.insurance_change < 0, "{}: a leveraged loss beyond margin lands on the fund or the pool", s.id);
        }
    }
}
