use anchor_lang::prelude::Pubkey;
use litesvm::types::FailedTransactionMetadata;
use solana_keypair::Keypair;
use solana_signer::Signer;
use vault::{error::VaultError, math, MarketStatus, PRICE_SCALE};

use crate::common::*;

struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    fn below(&mut self, n: u64) -> u64 {
        self.next() % n
    }
    fn range(&mut self, lo: u64, hi: u64) -> u64 {
        lo + self.below(hi - lo + 1)
    }
    fn chance(&mut self, pct: u64) -> bool {
        self.below(100) < pct
    }
}

const REFUSALS: &[VaultError] = &[
    VaultError::Paused, VaultError::MarketClosed, VaultError::StalePrice, VaultError::LeverageTooHigh, VaultError::MarginTooLow,
    VaultError::InsufficientPoolLiquidity, VaultError::MarketCapExceeded, VaultError::NotLiquidatable, VaultError::MarketNotResolved,
    VaultError::InvalidAmount, VaultError::FaucetLimitExceeded, VaultError::MarketNotPastClose, VaultError::MarketAlreadyResolved,
    VaultError::ZeroShares, VaultError::NotReduceOnly, VaultError::AlreadyDeleveraged, VaultError::PositionInsolvent,
    VaultError::InvalidReduceOnlyTime, VaultError::CutNotLiquidate, VaultError::OpenWouldBeLiquidatable, VaultError::SnapshotOutOfOrder,
    VaultError::SnapshotFinal, VaultError::SourceNotFinal, VaultError::QuoteExpired, VaultError::QuoteSizeExceeded,
    VaultError::ReduceOnlyNotEarlier, VaultError::MarketStillOpen, VaultError::ClosingAlreadyFrozen, VaultError::SnapshotHasResult,
    VaultError::ClosingNotFrozen, VaultError::ClosingWindowOpen, VaultError::NotAtRisk, VaultError::NeedsClosingProcessing,
    VaultError::SideCapExceeded, VaultError::HoldTimeNotMet, VaultError::LpBelowMinimum, VaultError::LpPriceOutOfBand,
    VaultError::ReduceLeavesTooLittle,
];

thread_local! {
    static TALLY: std::cell::RefCell<std::collections::BTreeMap<&'static str, (u64, u64)>> = Default::default();
}

fn ok<T>(what: &'static str, res: std::result::Result<T, FailedTransactionMetadata>) -> Option<T> {
    let done = res.is_ok();
    TALLY.with(|t| {
        let mut t = t.borrow_mut();
        let e = t.entry(what).or_default();
        if done { e.0 += 1 } else { e.1 += 1 }
    });
    match res {
        Ok(v) => Some(v),
        Err(e) => {
            let msg = format!("{:?}", e.err);
            let refused = REFUSALS.iter().any(|r| {
                let code: u32 = r.clone().into();
                msg.contains(&format!("Custom({code})"))
            });
            assert!(refused, "{what}: a failure that is not a business refusal: {msg}\nlogs: {:#?}", e.meta.logs);
            None
        }
    }
}

struct Pos {
    key: Pubkey,
    owner: usize,
    market: usize,
}

struct Mkt {
    key: Pubkey,
    done: bool,
}

struct Run {
    env: Env,
    rng: Rng,
    traders: Vec<Keypair>,
    lps: Vec<Keypair>,
    markets: Vec<Mkt>,
    positions: Vec<Pos>,
    created: u64,
    seed: u64,
    winners_paid: u64,
}

impl Run {
    fn new(seed: u64) -> Self {
        let mut env = Env::with_pool_and(1_000_000 * USD, insurance_params);
        let traders = (0..6).map(|_| env.user(5_000 * USD)).collect();
        let lps = (0..2).map(|_| env.user(200_000 * USD)).collect();
        let mut run = Run { env, rng: Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15).wrapping_add(1)), traders, lps, markets: Vec::new(), positions: Vec::new(), created: 0, seed, winners_paid: 0 };
        for _ in 0..3 {
            run.new_market();
        }
        run
    }

    fn new_market(&mut self) {
        let close_in = [5_400, 3 * 3_600, 26 * 3_600][self.rng.below(3) as usize];
        let id = format!("FZ-{}-{}", self.seed, self.created);
        self.created += 1;
        let lead = if close_in > 2 * 3_600 { 3_600 } else { 1_800 };
        let key = self.env.create_market_reduce_only(&id, close_in, lead);
        self.markets.push(Mkt { key, done: false });
    }

    fn price(&mut self) -> u64 {
        self.rng.range(20, 980) * 1_000
    }

    fn live_markets(&self) -> Vec<usize> {
        (0..self.markets.len()).filter(|&i| !self.markets[i].done).collect()
    }

    fn pick_position(&mut self) -> Option<usize> {
        if self.positions.is_empty() {
            return None;
        }
        Some(self.rng.below(self.positions.len() as u64) as usize)
    }

    fn forget_closed(&mut self) {
        let env = &self.env;
        self.positions.retain(|p| env.exists(&p.key));
    }

    fn step(&mut self) {
        let roll = self.rng.below(100);
        let live = self.live_markets();
        match roll {
            0..=29 if !live.is_empty() => {
                let m = live[self.rng.below(live.len() as u64) as usize];
                let t = self.rng.below(self.traders.len() as u64) as usize;
                let outcome = self.rng.below(2) as u8;
                let margin = self.rng.range(5, 150) * USD;
                let leverage = [10_000u32, 15_000, 20_000, 25_000, 30_000, 35_000, 40_000][self.rng.below(7) as usize];
                let price = self.price();
                let trader = self.traders[t].insecure_clone();
                let market = self.markets[m].key;
                if let Some(key) = ok("open", self.env.open(&trader, &market, outcome, margin, leverage, price)) {
                    self.positions.push(Pos { key, owner: t, market: m });
                }
            }
            30..=37 => {
                if let Some(i) = self.pick_position() {
                    let (key, owner) = (self.positions[i].key, self.positions[i].owner);
                    let price = self.price();
                    let trader = self.traders[owner].insecure_clone();
                    ok("close", self.env.close(&trader, &key, price));
                }
            }
            38..=47 => {
                if let Some(i) = self.pick_position() {
                    let (key, owner) = (self.positions[i].key, self.positions[i].owner);
                    let shares = self.env.position_state(&key).shares;
                    let part = shares * self.rng.range(10, 90) / 100;
                    let price = self.price();
                    let trader = self.traders[owner].insecure_clone();
                    ok("reduce", self.env.reduce(&trader, &key, part, price));
                }
            }
            48..=55 => {
                if let Some(i) = self.pick_position() {
                    let (key, owner) = (self.positions[i].key, self.positions[i].owner);
                    let trader = self.traders[owner].insecure_clone();
                    let amount = self.rng.range(1, 50) * USD;
                    let ix = self.env.ix_add_margin(&trader.pubkey(), &key, amount);
                    ok("add margin", self.env.send(&[ix], &trader, &[]));
                }
            }
            56..=65 => {
                if let Some(i) = self.pick_position() {
                    let key = self.positions[i].key;
                    let price = self.price();
                    ok("liquidate", self.env.liquidate(&key, price));
                }
            }
            66..=70 => {
                let l = self.rng.below(self.lps.len() as u64) as usize;
                let lp = self.lps[l].insecure_clone();
                let amount = self.rng.range(100, 20_000) * USD;
                if self.env.usdc(&lp.pubkey()) >= amount {
                    ok("lp deposit", self.env.lp_deposit(&lp, amount));
                }
            }
            71..=75 => {
                let l = self.rng.below(self.lps.len() as u64) as usize;
                let lp = self.lps[l].insecure_clone();
                let shares = self.env.lp_shares(&lp.pubkey()) * self.rng.range(1, 100) / 100;
                if shares > 0 {
                    ok("lp withdraw", self.env.lp_withdraw(&lp, shares));
                }
            }
            76..=86 => {
                let now = self.env.now();
                let cuttable: Vec<Pubkey> = self
                    .positions
                    .iter()
                    .filter(|p| self.env.market_state(&self.markets[p.market].key).phase(now) == MarketStatus::ReduceOnly)
                    .map(|p| p.key)
                    .collect();
                if !cuttable.is_empty() {
                    let key = cuttable[self.rng.below(cuttable.len() as u64) as usize];
                    let price = self.price();
                    ok("cut to 1x", self.env.deleverage(&key, price));
                }
            }
            _ => {
                let secs = self.rng.range(30, 40 * 60) as i64;
                self.env.warp(secs);
            }
        }
        self.forget_closed();
        self.finish_due_markets();
    }

    fn finish_due_markets(&mut self) {
        for m in 0..self.markets.len() {
            if self.markets[m].done || self.env.now() < self.env.market_state(&self.markets[m].key).close_ts {
                continue;
            }
            self.finish(m);
            self.new_market();
        }
    }

    fn finish(&mut self, m: usize) {
        let market = self.markets[m].key;
        let operator = self.env.operator.insecure_clone();
        let in_market: Vec<Pubkey> = self.positions.iter().filter(|p| p.market == m).map(|p| p.key).collect();
        if self.rng.chance(60) {
            let p = self.price();
            if ok("freeze closing", self.env.freeze_closing(&market, [p, PRICE_SCALE - p])).is_some() {
                for key in &in_market {
                    if self.env.exists(key) && self.env.position_state(key).needs_closing().unwrap() {
                        ok("process closing", self.env.process_closing(&operator, key));
                    }
                }
            }
        }
        ok("close market", self.env.close_market(&market));
        let void = self.rng.chance(10);
        let winner = self.rng.below(2) as u8;
        self.env.resolve(&market, winner, void).unwrap();
        let state = self.env.market_state(&market);
        let cfg = self.env.config_state();
        let settler = self.env.user(0);
        self.env.svm.airdrop(&settler.pubkey(), 1_000_000_000).unwrap();
        for key in in_market {
            if !self.env.exists(&key) {
                continue;
            }
            let pos = self.env.position_state(&key);
            let owner = pos.owner;
            let had = self.env.usdc(&owner);
            self.env.settle(&settler, &key).unwrap();
            let got = self.env.usdc(&owner) - had;
            if !void && pos.outcome == state.winning_outcome {
                let fee = math::holding_fee(pos.notional, cfg.holding_fee_bps_per_day, pos.last_fee_ts, state.resolved_ts).unwrap();
                let c = math::close_amounts(pos.margin, pos.shares, pos.entry_price, PRICE_SCALE, fee, cfg.profit_fee_bps, cfg.protocol_share_bps).unwrap();
                assert_eq!(got, c.to_trader, "seed {}: winner {key} paid in full", self.seed);
                self.winners_paid += 1;
            }
        }
        let after = self.env.market_state(&market);
        assert_eq!((after.reserved, after.open_positions, after.side_reserved), (0, 0, [0, 0]), "seed {}: market {market} fully settled", self.seed);
        self.markets[m].done = true;
        self.forget_closed();
    }

    fn wind_down(&mut self) {
        for m in 0..self.markets.len() {
            if self.markets[m].done {
                continue;
            }
            let close_ts = self.env.market_state(&self.markets[m].key).close_ts;
            if self.env.now() < close_ts {
                let wait = close_ts - self.env.now();
                self.env.warp(wait);
            }
            self.finish(m);
        }
        let pool = self.env.pool_state();
        assert_eq!((pool.reserved, pool.total_margin, pool.open_positions), (0, 0, 0), "seed {}: every position settled", self.seed);
    }
}

fn steps() -> u64 {
    std::env::var("FUZZ_STEPS").ok().and_then(|v| v.parse().ok()).unwrap_or(300)
}

fn seeds() -> u64 {
    std::env::var("FUZZ_SEEDS").ok().and_then(|v| v.parse().ok()).unwrap_or(4)
}

#[test]
fn random_sequences_keep_every_invariant_and_pay_every_winner() {
    let mut paid = 0;
    for seed in 1..=seeds() {
        let mut run = Run::new(seed);
        for _ in 0..steps() {
            run.step();
        }
        run.wind_down();
        paid += run.winners_paid;
    }
    TALLY.with(|t| {
        for (what, (done, refused)) in t.borrow().iter() {
            println!("{what:>16}: {done:>6} done, {refused:>6} refused");
        }
    });
    println!("{:>16}: {paid:>6} paid exactly the settlement formula", "winners");
    assert!(paid > 0, "the run settled at least one winner");
}
