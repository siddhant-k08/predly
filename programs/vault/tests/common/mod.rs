
#![allow(dead_code)]

use anchor_lang::{
    prelude::*,
    solana_program::{bpf_loader_upgradeable, instruction::Instruction},
    AccountDeserialize, InstructionData, ToAccountMetas,
};
use anchor_spl::{associated_token::get_associated_token_address, token::TokenAccount};
use litesvm::{
    types::{FailedTransactionMetadata, TransactionMetadata},
    LiteSVM,
};
use litesvm_token::CreateMint;
use solana_keypair::Keypair;
use solana_message::{Message, VersionedMessage};
use solana_signer::Signer;
use solana_transaction::versioned::VersionedTransaction;
use vault::{
    error::VaultError, instructions::market::market_id_for, quote::PriceQuote, QUOTE_CLOSE, QUOTE_LP_DEPOSIT, QUOTE_LP_WITHDRAW, QUOTE_OPEN, QUOTE_REDUCE, ConfigParams, LP_PRICE_SCALE, VIRTUAL_LP_ASSETS, VIRTUAL_LP_SHARES, MarginStep, Market, MarketRisk, Pool,
    Position, SourcePhase, CONFIG_SEED, FAUCET_SEED, INSURANCE_SEED, LP_MINT_SEED, MARKET_RISK_SEED, MARKET_SEED, TRADER_SEED, MINT_AUTHORITY_SEED, POOL_SEED,
    POSITION_SEED, PRICE_SCALE, SOURCE_MANUAL, VAULT_SEED,
};

pub const USD: u64 = 1_000_000;

pub fn test_price_signer() -> Keypair {
    Keypair::new_from_array([7; 32])
}

pub const QUOTE_TTL: i64 = 15;
pub const SHARE: u64 = 1_000_000;
pub const BASE_TS: i64 = 1_800_000_000;
pub const LAMPORTS: u64 = 1_000_000_000;

pub type TxResult = std::result::Result<TransactionMetadata, FailedTransactionMetadata>;

pub fn pda(seeds: &[&[u8]]) -> Pubkey {
    Pubkey::find_program_address(seeds, &vault::ID).0
}

pub fn ata(owner: &Pubkey, mint: &Pubkey) -> Pubkey {
    get_associated_token_address(owner, mint)
}

pub fn price(p: f64) -> u64 {
    (p * PRICE_SCALE as f64).round() as u64
}

pub fn usd(x: f64) -> u64 {
    (x * USD as f64).round() as u64
}

pub fn default_params(operator: Pubkey) -> ConfigParams {
    ConfigParams {
        operator,
        price_signer: test_price_signer().pubkey(),
        max_leverage_bps: 40_000,
        entry_margin_bps: 2_500,
        margin_steps: [MarginStep::default(); 3],
        oi_margin_start_bps: 0,
        oi_margin_addon_bps: 0,
        maint_margin_bps: 2_000,
        open_fee_bps: 10,
        profit_fee_bps: 1_000,
        protocol_share_bps: 3_000,
        holding_fee_bps_per_day: 5,
        market_cap_bps: 500,
        max_price_age_secs: 30,
        settle_window_secs: 3_600,
        closing_window_secs: 600,
        liq_floor: 0,
        liq_floor_entry_bps: 0,
        liq_target_bps: 3_000,
        liq_penalty_bps: 10_000,
        liq_min_remaining_bps: 1_000,
        liq_min_partial_value: 10 * USD,
        liq_partial: false,
        insurance_fee_bps: 0,
        insurance_penalty_bps: 0,
        min_margin: USD,
        faucet_daily_limit: 1_000 * USD,
        side_cap_bps: 0,
        min_hold_secs: 0,
        min_open_price: 0,
        max_open_price: 0,
    }
}

pub fn provisional_params(operator: Pubkey) -> ConfigParams {
    ConfigParams {
        liq_floor: 50_000,
        liq_penalty_bps: 5_000,
        liq_partial: true,
        ..default_params(operator)
    }
}

pub fn dynamic_margin_params(operator: Pubkey) -> ConfigParams {
    ConfigParams {
        margin_steps: [
            MarginStep { within_secs: 86_400, margin_bps: 3_333 },
            MarginStep { within_secs: 3_600, margin_bps: 5_000 },
            MarginStep { within_secs: 900, margin_bps: 6_666 },
        ],
        oi_margin_start_bps: 2_500,
        oi_margin_addon_bps: 2_500,
        ..phase1_params(operator)
    }
}

pub fn insurance_params(operator: Pubkey) -> ConfigParams {
    ConfigParams {
        insurance_fee_bps: 1_000,
        insurance_penalty_bps: 5_000,
        ..dynamic_margin_params(operator)
    }
}

pub fn phase1_params(operator: Pubkey) -> ConfigParams {
    ConfigParams {
        liq_floor: 0,
        liq_floor_entry_bps: 1_500,
        liq_target_bps: 4_000,
        liq_penalty_bps: 2_500,
        liq_partial: true,
        ..default_params(operator)
    }
}

pub fn assert_vault_err(res: TxResult, expected: VaultError) {
    let code: u32 = expected.into();
    assert_custom_err(res, code);
}

pub fn assert_custom_err(res: TxResult, code: u32) {
    match res {
        Ok(_) => panic!("expected custom error {code}, but the transaction succeeded"),
        Err(e) => {
            let msg = format!("{:?}", e.err);
            assert!(
                msg.contains(&format!("Custom({code})")),
                "expected Custom({code}), got {msg}\nlogs: {:#?}",
                e.meta.logs
            );
        }
    }
}

pub struct Env {
    pub svm: LiteSVM,
    pub admin: Keypair,
    pub operator: Keypair,
    pub price_signer: Keypair,
    pub usdc_mint: Pubkey,
    pub treasury: Pubkey,
    pub config: Pubkey,
    pub pool: Pubkey,
    pub vault: Pubkey,
    pub insurance_vault: Pubkey,
    pub lp_mint: Pubkey,
    pub mint_authority: Pubkey,
    next_nonce: u64,
}

impl Env {
    pub fn new() -> Self {
        let mut env = Self::uninitialized();
        let admin = env.admin.insecure_clone();
        let params = default_params(env.operator.pubkey());
        env.send(&[env.ix_initialize(&admin.pubkey(), params)], &admin, &[])
            .expect("initialize");
        env
    }

    pub fn with_pool(lp_amount: u64) -> Self {
        let mut env = Self::new();
        let lp = env.user(lp_amount);
        env.lp_deposit(&lp, lp_amount).expect("seed pool");
        env
    }

    pub fn with_pool_and(lp_amount: u64, params: fn(Pubkey) -> ConfigParams) -> Self {
        let mut env = Self::uninitialized();
        let admin = env.admin.insecure_clone();
        let p = params(env.operator.pubkey());
        env.send(&[env.ix_initialize(&admin.pubkey(), p)], &admin, &[])
            .expect("initialize");
        let lp = env.user(lp_amount);
        env.lp_deposit(&lp, lp_amount).expect("seed pool");
        env
    }

    pub fn uninitialized() -> Self {
        let mut svm = LiteSVM::new();
        let so = concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/deploy/vault.so");
        svm.add_program_from_file(vault::ID, so)
            .expect("load target/deploy/vault.so (run `anchor build` first)");

        let admin = Keypair::new();
        let operator = Keypair::new();
        svm.airdrop(&admin.pubkey(), 100 * LAMPORTS).unwrap();
        svm.airdrop(&operator.pubkey(), 100 * LAMPORTS).unwrap();

        let program_data =
            Pubkey::find_program_address(&[vault::ID.as_ref()], &bpf_loader_upgradeable::ID).0;
        let mut acc = svm.get_account(&program_data).unwrap();
        acc.data[12] = 1;
        acc.data[13..45].copy_from_slice(admin.pubkey().as_ref());
        svm.set_account(program_data, acc).unwrap();

        let mint_authority = pda(&[MINT_AUTHORITY_SEED]);
        let usdc_mint = CreateMint::new(&mut svm, &admin)
            .authority(&mint_authority)
            .decimals(6)
            .send()
            .unwrap();
        let treasury = litesvm_token::CreateAssociatedTokenAccount::new(&mut svm, &admin, &usdc_mint)
            .owner(&admin.pubkey())
            .send()
            .unwrap();

        let mut env = Self {
            svm,
            admin,
            operator,
            price_signer: test_price_signer(),
            usdc_mint,
            treasury,
            config: pda(&[CONFIG_SEED]),
            pool: pda(&[POOL_SEED]),
            vault: pda(&[VAULT_SEED]),
            insurance_vault: pda(&[INSURANCE_SEED]),
            lp_mint: pda(&[LP_MINT_SEED]),
            mint_authority,
            next_nonce: 1,
        };
        env.set_time(BASE_TS);
        env
    }


    pub fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    pub fn set_time(&mut self, ts: i64) {
        let mut clock: Clock = self.svm.get_sysvar();
        clock.unix_timestamp = ts;
        clock.slot += 1;
        self.svm.set_sysvar(&clock);
    }

    pub fn warp(&mut self, secs: i64) {
        let now = self.now();
        self.set_time(now + secs);
    }


    pub fn send(&mut self, ixs: &[Instruction], payer: &Keypair, signers: &[&Keypair]) -> TxResult {
        self.svm.expire_blockhash();
        let blockhash = self.svm.latest_blockhash();
        let msg = Message::new_with_blockhash(ixs, Some(&payer.pubkey()), &blockhash);
        let mut all: Vec<&Keypair> = vec![payer];
        for s in signers {
            if !all.iter().any(|k| k.pubkey() == s.pubkey()) {
                all.push(s);
            }
        }
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &all)
            .expect("sign transaction");
        let res = self.svm.send_transaction(tx);
        if res.is_ok() {
            self.assert_invariant();
        }
        res
    }

    pub fn assert_invariant(&self) {
        if self.svm.get_account(&self.pool).is_none() {
            return;
        }
        let pool = self.pool_state();
        let vault = self.token_balance(&self.vault);
        assert_eq!(
            vault,
            pool.lp_assets + pool.total_margin + pool.protocol_fees,
            "vault balance must equal lp_assets + total_margin + protocol_fees: {pool:?}"
        );
        assert!(pool.lp_assets >= pool.reserved, "pool must cover reserves: {pool:?}");
        assert_eq!(
            self.token_balance(&self.insurance_vault),
            pool.insurance,
            "insurance vault balance must equal pool.insurance: {pool:?}"
        );
        let mut at_risk: std::collections::HashMap<Pubkey, u32> = Default::default();
        let mut side_payouts: std::collections::HashMap<Pubkey, [u64; 2]> = Default::default();
        let mut markets = Vec::new();
        let (mut margins, mut positions) = (0u64, 0u64);
        for (addr, acc) in self.svm.get_program_accounts(&vault::ID) {
            let mut data: &[u8] = &acc.data;
            if let Ok(p) = Position::try_deserialize(&mut data) {
                if p.needs_closing().unwrap() {
                    *at_risk.entry(p.market).or_default() += 1;
                }
                side_payouts.entry(p.market).or_default()[p.outcome as usize] += p.max_payout;
                margins += p.margin;
                positions += 1;
                continue;
            }
            let mut data: &[u8] = &acc.data;
            if let Ok(m) = Market::try_deserialize(&mut data) {
                markets.push((addr, m));
            }
        }
        assert_eq!(pool.total_margin, margins, "pool.total_margin vs the sum of position margins: {pool:?}");
        assert_eq!(pool.open_positions, positions, "pool.open_positions vs the number of position accounts: {pool:?}");
        let reserved: u64 = markets.iter().map(|(_, m)| m.reserved).sum();
        assert_eq!(pool.reserved, reserved, "pool.reserved vs the sum of market reserves: {pool:?}");
        for (addr, m) in markets {
            let actual = at_risk.get(&addr).copied().unwrap_or(0);
            assert_eq!(m.at_risk_positions, actual, "market {addr}: stored at-risk count vs its positions");
            let sides = side_payouts.get(&addr).copied().unwrap_or([0, 0]);
            assert_eq!(m.side_reserved, sides, "market {addr}: reserved payout per side vs its positions");
            assert_eq!(m.reserved, sides[0] + sides[1], "market {addr}: reserved payout vs its positions");
        }
    }


    pub fn fetch<T: AccountDeserialize>(&self, addr: &Pubkey) -> T {
        let acc = self.svm.get_account(addr).expect("account exists");
        T::try_deserialize(&mut acc.data.as_slice()).expect("deserialize")
    }

    pub fn exists(&self, addr: &Pubkey) -> bool {
        self.svm.get_account(addr).is_some_and(|a| a.lamports > 0)
    }

    pub fn pool_state(&self) -> Pool {
        self.fetch(&self.pool)
    }

    pub fn config_state(&self) -> vault::Config {
        self.fetch(&self.config)
    }

    pub fn market_state(&self, market: &Pubkey) -> Market {
        self.fetch(market)
    }

    pub fn position_state(&self, position: &Pubkey) -> Position {
        self.fetch(position)
    }

    pub fn token_balance(&self, addr: &Pubkey) -> u64 {
        match self.svm.get_account(addr) {
            Some(acc) if !acc.data.is_empty() => {
                TokenAccount::try_deserialize(&mut acc.data.as_slice())
                    .map(|t| t.amount)
                    .unwrap_or(0)
            }
            _ => 0,
        }
    }

    pub fn usdc(&self, owner: &Pubkey) -> u64 {
        self.token_balance(&ata(owner, &self.usdc_mint))
    }

    pub fn lp_shares(&self, owner: &Pubkey) -> u64 {
        self.token_balance(&ata(owner, &self.lp_mint))
    }

    pub fn lamports(&self, addr: &Pubkey) -> u64 {
        self.svm.get_account(addr).map(|a| a.lamports).unwrap_or(0)
    }


    pub fn user(&mut self, usdc_amount: u64) -> Keypair {
        let kp = Keypair::new();
        self.svm.airdrop(&kp.pubkey(), 10 * LAMPORTS).unwrap();
        litesvm_token::CreateAssociatedTokenAccount::new(&mut self.svm, &kp, &self.usdc_mint)
            .owner(&kp.pubkey())
            .send()
            .unwrap();
        if usdc_amount > 0 {
            let admin = self.admin.insecure_clone();
            let ix = self.ix_admin_mint(&admin.pubkey(), &ata(&kp.pubkey(), &self.usdc_mint), usdc_amount);
            self.send(&[ix], &admin, &[]).expect("admin_mint");
        }
        kp
    }

    pub fn next_nonce(&mut self) -> u64 {
        self.next_nonce += 1;
        self.next_nonce
    }


    pub fn program_data() -> Pubkey {
        Pubkey::find_program_address(&[vault::ID.as_ref()], &bpf_loader_upgradeable::ID).0
    }

    pub fn ix_initialize(&self, admin: &Pubkey, params: ConfigParams) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::Initialize { params }.data(),
            vault::accounts::Initialize {
                admin: *admin,
                config: self.config,
                pool: self.pool,
                usdc_mint: self.usdc_mint,
                mint_authority: self.mint_authority,
                vault: self.vault,
                insurance_vault: self.insurance_vault,
                lp_mint: self.lp_mint,
                treasury: self.treasury,
                program: vault::ID,
                program_data: Self::program_data(),
                token_program: anchor_spl::token::ID,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_set_config(&self, admin: &Pubkey, params: ConfigParams) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::SetConfig { params }.data(),
            vault::accounts::SetConfig {
                admin: *admin,
                config: self.config,
                treasury: self.treasury,
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_resize_config(&self, admin: &Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::ResizeConfig {}.data(),
            vault::accounts::ResizeConfig { admin: *admin, config: self.config, system_program: anchor_lang::system_program::ID }
                .to_account_metas(None),
        )
    }

    pub fn ix_resize_pool(&self, admin: &Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::ResizePool {}.data(),
            vault::accounts::ResizePool { admin: *admin, config: self.config, pool: self.pool, system_program: anchor_lang::system_program::ID }
                .to_account_metas(None),
        )
    }

    pub fn ix_upgrade_market(&self, payer: &Pubkey, market: &Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::UpgradeMarket {}.data(),
            vault::accounts::UpgradeMarket { payer: *payer, market: *market, system_program: anchor_lang::system_program::ID }
                .to_account_metas(None),
        )
    }

    pub fn ix_upgrade_position(&self, payer: &Pubkey, position: &Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::UpgradePosition {}.data(),
            vault::accounts::UpgradePosition { payer: *payer, position: *position, system_program: anchor_lang::system_program::ID }
                .to_account_metas(None),
        )
    }

    pub fn ix_set_borrow_curve(&self, admin: &Pubkey, curve: vault::BorrowCurve) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::SetBorrowCurve { curve }.data(),
            vault::accounts::SetBorrowCurve { admin: *admin, config: self.config, pool: self.pool }.to_account_metas(None),
        )
    }

    pub fn set_risk_tier(&mut self, index: u8, tier: vault::RiskTier) -> TxResult {
        let admin = self.admin.insecure_clone();
        let ix = Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::SetRiskTier { index, tier }.data(),
            vault::accounts::SetRiskTier { admin: admin.pubkey(), config: self.config }.to_account_metas(None),
        );
        self.send(&[ix], &admin, &[])
    }

    pub fn ix_set_market_tier(&self, admin: &Pubkey, market: &Pubkey, risk_tier: u8) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::SetMarketTier { risk_tier }.data(),
            vault::accounts::SetMarketTier { admin: *admin, config: self.config, market: *market }.to_account_metas(None),
        )
    }

    pub fn create_market_in_tier(&mut self, source_id: &str, close_in: i64, risk_tier: u8) -> TxResult {
        let operator = self.operator.insecure_clone();
        let close_ts = self.now() + close_in;
        let ix = self.ix_create_market_in_tier(&operator.pubkey(), source_id, close_ts, close_ts, risk_tier);
        self.send(&[ix], &operator, &[])
    }

    pub fn set_borrow_curve(&mut self, curve: vault::BorrowCurve) -> TxResult {
        let admin = self.admin.insecure_clone();
        let ix = self.ix_set_borrow_curve(&admin.pubkey(), curve);
        self.send(&[ix], &admin, &[])
    }

    pub fn ix_set_paused(&self, authority: &Pubkey, paused: bool) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::SetPaused { paused }.data(),
            vault::accounts::SetPaused {
                authority: *authority,
                config: self.config,
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_faucet(&self, payer: &Pubkey, user: &Pubkey, amount: u64) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::Faucet { amount }.data(),
            vault::accounts::Faucet {
                payer: *payer,
                user: *user,
                config: self.config,
                usdc_mint: self.usdc_mint,
                mint_authority: self.mint_authority,
                claim: pda(&[FAUCET_SEED, user.as_ref()]),
                user_usdc: ata(user, &self.usdc_mint),
                token_program: anchor_spl::token::ID,
                associated_token_program: anchor_spl::associated_token::ID,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_admin_mint(&self, admin: &Pubkey, destination: &Pubkey, amount: u64) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::AdminMint { amount }.data(),
            vault::accounts::AdminMint {
                admin: *admin,
                config: self.config,
                usdc_mint: self.usdc_mint,
                mint_authority: self.mint_authority,
                destination: *destination,
                token_program: anchor_spl::token::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn market_address(source_id: &str) -> Pubkey {
        pda(&[MARKET_SEED, &market_id_for(SOURCE_MANUAL, source_id)])
    }

    pub fn ix_create_market(&self, operator: &Pubkey, source_id: &str, close_ts: i64) -> Instruction {
        self.ix_create_market_at(operator, source_id, close_ts, close_ts)
    }

    pub fn ix_create_market_at(
        &self,
        operator: &Pubkey,
        source_id: &str,
        close_ts: i64,
        reduce_only_ts: i64,
    ) -> Instruction {
        self.ix_create_market_in_tier(operator, source_id, close_ts, reduce_only_ts, 0)
    }

    pub fn ix_create_market_in_tier(
        &self,
        operator: &Pubkey,
        source_id: &str,
        close_ts: i64,
        reduce_only_ts: i64,
        risk_tier: u8,
    ) -> Instruction {
        let market_id = market_id_for(SOURCE_MANUAL, source_id);
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::CreateMarket {
                market_id,
                source: SOURCE_MANUAL,
                source_id: source_id.to_string(),
                close_ts,
                reduce_only_ts,
                risk_tier,
            }
            .data(),
            vault::accounts::CreateMarket {
                operator: *operator,
                config: self.config,
                market: pda(&[MARKET_SEED, &market_id]),
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    fn operator_market_metas(&self, operator: &Pubkey, market: &Pubkey) -> Vec<AccountMeta> {
        vault::accounts::OperatorMarket {
            operator: *operator,
            config: self.config,
            market: *market,
        }
        .to_account_metas(None)
    }

    pub fn ix_close_market(&self, operator: &Pubkey, market: &Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::CloseMarket {}.data(),
            self.operator_market_metas(operator, market),
        )
    }

    pub fn ix_resolve_market(&self, operator: &Pubkey, market: &Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::ResolveMarket {}.data(),
            vault::accounts::ResolveMarket {
                operator: *operator,
                config: self.config,
                market: *market,
                market_risk: Self::market_risk_address(market),
                pool: Some(self.pool),
            }
            .to_account_metas(None),
        )
    }

    pub fn market_risk_address(market: &Pubkey) -> Pubkey {
        pda(&[MARKET_RISK_SEED, market.as_ref()])
    }

    pub fn market_risk_state(&self, market: &Pubkey) -> MarketRisk {
        self.fetch(&Self::market_risk_address(market))
    }

    pub fn ix_push_snapshot(
        &self,
        operator: &Pubkey,
        market: &Pubkey,
        mark: [u64; 2],
        index: [u64; 2],
        price_ts: i64,
        phase: SourcePhase,
    ) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::PushSnapshot { mark, index, price_ts, phase }.data(),
            vault::accounts::PushSnapshot {
                operator: *operator,
                config: self.config,
                market: *market,
                market_risk: Self::market_risk_address(market),
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_snapshot_at(&self, market: &Pubkey, outcome: u8, price: u64, price_ts: i64) -> Instruction {
        let other = PRICE_SCALE.saturating_sub(price);
        let mark = if outcome == 0 { [price, other] } else { [other, price] };
        self.ix_push_snapshot(&self.operator.pubkey(), market, mark, mark, price_ts, SourcePhase::Open)
    }

    pub fn ix_move_reduce_only(&self, operator: &Pubkey, market: &Pubkey, reduce_only_ts: i64) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::MoveReduceOnly { reduce_only_ts }.data(),
            vault::accounts::MoveReduceOnly { operator: *operator, config: self.config, market: *market }
                .to_account_metas(None),
        )
    }

    pub fn ix_freeze_closing(&self, operator: &Pubkey, market: &Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::FreezeClosingSnapshot {}.data(),
            vault::accounts::FreezeClosingSnapshot {
                operator: *operator,
                config: self.config,
                market: *market,
                market_risk: Self::market_risk_address(market),
                pool: Some(self.pool),
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_process_closing(&self, processor: &Pubkey, position: &Pubkey) -> Instruction {
        let pos = self.position_state(position);
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::ProcessClosing {}.data(),
            vault::accounts::ProcessClosing {
                processor: *processor,
                config: self.config,
                pool: self.pool,
                market: pos.market,
                position: *position,
                owner: pos.owner,
                vault: self.vault,
                insurance_vault: self.insurance_vault,
                usdc_mint: self.usdc_mint,
                owner_usdc: ata(&pos.owner, &self.usdc_mint),
                rent_payer: pos.rent_payer,
                token_program: anchor_spl::token::ID,
                associated_token_program: anchor_spl::associated_token::ID,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn move_reduce_only(&mut self, market: &Pubkey, reduce_only_ts: i64) -> TxResult {
        let operator = self.operator.insecure_clone();
        let ix = self.ix_move_reduce_only(&operator.pubkey(), market, reduce_only_ts);
        self.send(&[ix], &operator, &[])
    }

    pub fn freeze_closing(&mut self, market: &Pubkey, mark: [u64; 2]) -> TxResult {
        let operator = self.operator.insecure_clone();
        let push = self.ix_push_snapshot(&operator.pubkey(), market, mark, mark, self.now(), SourcePhase::Closed);
        let freeze = self.ix_freeze_closing(&operator.pubkey(), market);
        self.send(&[push, freeze], &operator, &[])
    }

    pub fn process_closing(&mut self, processor: &Keypair, position: &Pubkey) -> TxResult {
        let ix = self.ix_process_closing(&processor.pubkey(), position);
        self.send(&[ix], processor, &[])
    }

    pub fn push_snapshot(
        &mut self,
        market: &Pubkey,
        mark: [u64; 2],
        index: [u64; 2],
        price_ts: i64,
        phase: SourcePhase,
    ) -> TxResult {
        let operator = self.operator.insecure_clone();
        let ix = self.ix_push_snapshot(&operator.pubkey(), market, mark, index, price_ts, phase);
        self.send(&[ix], &operator, &[])
    }

    pub fn lp_supply(&self) -> u64 {
        let acc = self.svm.get_account(&self.lp_mint).expect("lp mint");
        anchor_spl::token::Mint::try_deserialize(&mut acc.data.as_slice()).unwrap().supply
    }

    pub fn book_lp_price(&self) -> u64 {
        let pool = self.pool_state();
        vault::math::mul_div_floor(pool.lp_assets + VIRTUAL_LP_ASSETS, LP_PRICE_SCALE, self.lp_supply() + VIRTUAL_LP_SHARES).unwrap()
    }

    pub fn lp_quote(&self, owner: &Pubkey, action: u8, size: u64, share_price: u64, price_ts: i64) -> PriceQuote {
        PriceQuote {
            program: vault::ID,
            action,
            owner: *owner,
            market: self.pool,
            position: Pubkey::default(),
            outcome: 0,
            price: share_price,
            max_size: size,
            price_ts,
            expiry: self.now() + QUOTE_TTL,
        }
    }

    pub fn ixs_lp_deposit_at(&self, owner: &Pubkey, amount: u64, min_shares: u64, quote: Option<PriceQuote>) -> Vec<Instruction> {
        let (price, ts, expiry) = quote.as_ref().map_or((0, 0, 0), |q| (q.price, q.price_ts, q.expiry));
        let mut ixs: Vec<Instruction> = quote.iter().map(|q| Self::ix_quote(&test_price_signer(), q)).collect();
        ixs.push(self.ix_lp_deposit_with(owner, owner, amount, min_shares, price, ts, expiry));
        ixs
    }

    pub fn ixs_lp_withdraw_at(&self, owner: &Pubkey, shares: u64, min_usdc: u64, quote: Option<PriceQuote>) -> Vec<Instruction> {
        let (price, ts, expiry) = quote.as_ref().map_or((0, 0, 0), |q| (q.price, q.price_ts, q.expiry));
        let mut ixs: Vec<Instruction> = quote.iter().map(|q| Self::ix_quote(&test_price_signer(), q)).collect();
        ixs.push(self.ix_lp_withdraw_with(owner, shares, min_usdc, price, ts, expiry));
        ixs
    }

    pub fn ix_lp_deposit(&self, payer: &Pubkey, owner: &Pubkey, amount: u64) -> Instruction {
        self.ix_lp_deposit_with(payer, owner, amount, 0, 0, 0, 0)
    }

    #[allow(clippy::too_many_arguments)]
    pub fn ix_lp_deposit_with(&self, payer: &Pubkey, owner: &Pubkey, amount: u64, min_shares: u64, share_price: u64, price_ts: i64, expiry: i64) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::LpDeposit { amount, min_shares, share_price, price_ts, expiry }.data(),
            vault::accounts::LpDeposit {
                payer: *payer,
                owner: *owner,
                config: self.config,
                pool: self.pool,
                vault: self.vault,
                lp_mint: self.lp_mint,
                usdc_mint: self.usdc_mint,
                owner_usdc: ata(owner, &self.usdc_mint),
                owner_lp: ata(owner, &self.lp_mint),
                token_program: anchor_spl::token::ID,
                associated_token_program: anchor_spl::associated_token::ID,
                system_program: anchor_lang::system_program::ID,
                instructions: solana_sdk_ids::sysvar::instructions::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_lp_withdraw(&self, owner: &Pubkey, shares: u64) -> Instruction {
        self.ix_lp_withdraw_with(owner, shares, 0, 0, 0, 0)
    }

    pub fn ix_lp_withdraw_with(&self, owner: &Pubkey, shares: u64, min_usdc: u64, share_price: u64, price_ts: i64, expiry: i64) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::LpWithdraw { shares, min_usdc, share_price, price_ts, expiry }.data(),
            vault::accounts::LpWithdraw {
                owner: *owner,
                config: self.config,
                pool: self.pool,
                vault: self.vault,
                lp_mint: self.lp_mint,
                usdc_mint: self.usdc_mint,
                owner_lp: ata(owner, &self.lp_mint),
                owner_usdc: ata(owner, &self.usdc_mint),
                token_program: anchor_spl::token::ID,
                instructions: solana_sdk_ids::sysvar::instructions::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_quote(signer: &Keypair, quote: &PriceQuote) -> Instruction {
        Self::ix_ed25519(signer, &quote.message().unwrap())
    }

    pub fn ix_ed25519(signer: &Keypair, message: &[u8]) -> Instruction {
        let signature = signer.sign_message(message);
        let (key_at, sig_at, msg_at) = (16u16, 48u16, 112u16);
        let mut data = vec![1u8, 0];
        for v in [sig_at, u16::MAX, key_at, u16::MAX, msg_at, message.len() as u16, u16::MAX] {
            data.extend_from_slice(&v.to_le_bytes());
        }
        data.extend_from_slice(signer.pubkey().as_ref());
        data.extend_from_slice(signature.as_ref());
        data.extend_from_slice(message);
        Instruction { program_id: solana_sdk_ids::ed25519_program::ID, accounts: vec![], data }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn open_quote(
        &self,
        owner: &Pubkey,
        market: &Pubkey,
        nonce: u64,
        outcome: u8,
        price: u64,
        max_notional: u64,
        price_ts: i64,
    ) -> PriceQuote {
        PriceQuote {
            program: vault::ID,
            action: QUOTE_OPEN,
            owner: *owner,
            market: *market,
            position: Self::position_address(owner, market, nonce),
            outcome,
            price,
            max_size: max_notional,
            price_ts,
            expiry: self.now() + QUOTE_TTL,
        }
    }

    pub fn close_quote(&self, owner: &Pubkey, position: &Pubkey, price: u64, price_ts: i64) -> PriceQuote {
        let pos = self.position_state(position);
        PriceQuote {
            program: vault::ID,
            action: QUOTE_CLOSE,
            owner: *owner,
            market: pos.market,
            position: *position,
            outcome: pos.outcome,
            price,
            max_size: pos.shares,
            price_ts,
            expiry: self.now() + QUOTE_TTL,
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn ixs_open(
        &self,
        payer: &Pubkey,
        owner: &Pubkey,
        market: &Pubkey,
        nonce: u64,
        outcome: u8,
        margin_in: u64,
        leverage_bps: u32,
        price: u64,
        price_ts: i64,
    ) -> [Instruction; 2] {
        let notional = (margin_in as u128 * leverage_bps as u128 / 10_000) as u64;
        let q = self.open_quote(owner, market, nonce, outcome, price, notional, price_ts);
        [
            Self::ix_quote(&self.price_signer, &q),
            self.ix_open(payer, owner, market, nonce, outcome, margin_in, leverage_bps, price, price_ts, q.max_size, q.expiry),
        ]
    }

    pub fn reduce_quote(&self, owner: &Pubkey, position: &Pubkey, close_shares: u64, price: u64, price_ts: i64) -> PriceQuote {
        let pos = self.position_state(position);
        PriceQuote {
            program: vault::ID,
            action: QUOTE_REDUCE,
            owner: *owner,
            market: pos.market,
            position: *position,
            outcome: pos.outcome,
            price,
            max_size: close_shares,
            price_ts,
            expiry: self.now() + QUOTE_TTL,
        }
    }

    pub fn ix_reduce(&self, owner: &Pubkey, position: &Pubkey, close_shares: u64, price: u64, price_ts: i64, expiry: i64) -> Instruction {
        let pos = self.position_state(position);
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::ReducePosition { close_shares, price, price_ts, expiry }.data(),
            vault::accounts::ReducePosition {
                owner: *owner,
                config: self.config,
                instructions: solana_sdk_ids::sysvar::instructions::ID,
                pool: self.pool,
                market: pos.market,
                position: *position,
                vault: self.vault,
                insurance_vault: self.insurance_vault,
                usdc_mint: self.usdc_mint,
                owner_usdc: ata(owner, &self.usdc_mint),
                token_program: anchor_spl::token::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn reduce(&mut self, trader: &Keypair, position: &Pubkey, close_shares: u64, price: u64) -> TxResult {
        let q = self.reduce_quote(&trader.pubkey(), position, close_shares, price, self.now());
        let ixs = [Self::ix_quote(&self.price_signer, &q), self.ix_reduce(&trader.pubkey(), position, close_shares, price, q.price_ts, q.expiry)];
        self.send(&ixs, trader, &[])
    }

    pub fn ixs_close(&self, owner: &Pubkey, position: &Pubkey, price: u64, price_ts: i64) -> [Instruction; 2] {
        let q = self.close_quote(owner, position, price, price_ts);
        [Self::ix_quote(&self.price_signer, &q), self.ix_close(owner, position, price, price_ts, q.max_size, q.expiry)]
    }

    pub fn position_address(owner: &Pubkey, market: &Pubkey, nonce: u64) -> Pubkey {
        pda(&[POSITION_SEED, owner.as_ref(), market.as_ref(), &nonce.to_le_bytes()])
    }

    #[allow(clippy::too_many_arguments)]
    #[allow(clippy::too_many_arguments)]
    pub fn ix_open(
        &self,
        payer: &Pubkey,
        owner: &Pubkey,
        market: &Pubkey,
        nonce: u64,
        outcome: u8,
        margin_in: u64,
        leverage_bps: u32,
        price: u64,
        price_ts: i64,
        max_notional: u64,
        expiry: i64,
    ) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::OpenPosition {
                nonce,
                outcome,
                margin_in,
                leverage_bps,
                price,
                price_ts,
                max_notional,
                expiry,
            }
            .data(),
            vault::accounts::OpenPosition {
                payer: *payer,
                owner: *owner,
                config: self.config,
                trader_state: pda(&[TRADER_SEED, owner.as_ref()]),
                instructions: solana_sdk_ids::sysvar::instructions::ID,
                pool: self.pool,
                market: *market,
                position: Self::position_address(owner, market, nonce),
                vault: self.vault,
                insurance_vault: self.insurance_vault,
                usdc_mint: self.usdc_mint,
                owner_usdc: ata(owner, &self.usdc_mint),
                token_program: anchor_spl::token::ID,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_add_margin(&self, owner: &Pubkey, position: &Pubkey, amount: u64) -> Instruction {
        let pos = self.position_state(position);
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::AddMargin { amount }.data(),
            vault::accounts::AddMargin {
                owner: *owner,
                config: self.config,
                pool: self.pool,
                market: pos.market,
                position: *position,
                vault: self.vault,
                insurance_vault: self.insurance_vault,
                usdc_mint: self.usdc_mint,
                owner_usdc: ata(owner, &self.usdc_mint),
                token_program: anchor_spl::token::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_close(
        &self,
        owner: &Pubkey,
        position: &Pubkey,
        price: u64,
        price_ts: i64,
        max_shares: u64,
        expiry: i64,
    ) -> Instruction {
        let pos = self.position_state(position);
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::ClosePosition { price, price_ts, max_shares, expiry }.data(),
            vault::accounts::ClosePosition {
                owner: *owner,
                config: self.config,
                instructions: solana_sdk_ids::sysvar::instructions::ID,
                pool: self.pool,
                market: pos.market,
                position: *position,
                vault: self.vault,
                insurance_vault: self.insurance_vault,
                usdc_mint: self.usdc_mint,
                owner_usdc: ata(owner, &self.usdc_mint),
                rent_payer: pos.rent_payer,
                token_program: anchor_spl::token::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_liquidate(&self, operator: &Pubkey, position: &Pubkey) -> Instruction {
        let pos = self.position_state(position);
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::Liquidate {}.data(),
            vault::accounts::Liquidate {
                operator: *operator,
                config: self.config,
                pool: self.pool,
                market: pos.market,
                market_risk: Self::market_risk_address(&pos.market),
                position: *position,
                owner: pos.owner,
                vault: self.vault,
                insurance_vault: self.insurance_vault,
                usdc_mint: self.usdc_mint,
                owner_usdc: ata(&pos.owner, &self.usdc_mint),
                rent_payer: pos.rent_payer,
                token_program: anchor_spl::token::ID,
                associated_token_program: anchor_spl::associated_token::ID,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_deleverage(&self, operator: &Pubkey, position: &Pubkey) -> Instruction {
        let pos = self.position_state(position);
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::DeleveragePosition {}.data(),
            vault::accounts::DeleveragePosition {
                operator: *operator,
                config: self.config,
                pool: self.pool,
                market: pos.market,
                market_risk: Self::market_risk_address(&pos.market),
                position: *position,
                vault: self.vault,
                insurance_vault: self.insurance_vault,
                usdc_mint: self.usdc_mint,
                token_program: anchor_spl::token::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_settle(&self, settler: &Pubkey, position: &Pubkey) -> Instruction {
        let pos = self.position_state(position);
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::SettlePosition {}.data(),
            vault::accounts::SettlePosition {
                settler: *settler,
                config: self.config,
                pool: self.pool,
                market: pos.market,
                position: *position,
                owner: pos.owner,
                vault: self.vault,
                insurance_vault: self.insurance_vault,
                usdc_mint: self.usdc_mint,
                owner_usdc: ata(&pos.owner, &self.usdc_mint),
                rent_payer: pos.rent_payer,
                token_program: anchor_spl::token::ID,
                associated_token_program: anchor_spl::associated_token::ID,
                system_program: anchor_lang::system_program::ID,
            }
            .to_account_metas(None),
        )
    }

    pub fn ix_collect_fees(&self, admin: &Pubkey) -> Instruction {
        Instruction::new_with_bytes(
            vault::ID,
            &vault::instruction::CollectProtocolFees {}.data(),
            vault::accounts::CollectProtocolFees {
                admin: *admin,
                config: self.config,
                pool: self.pool,
                vault: self.vault,
                usdc_mint: self.usdc_mint,
                treasury: self.treasury,
                token_program: anchor_spl::token::ID,
            }
            .to_account_metas(None),
        )
    }


    pub fn lp_deposit(&mut self, lp: &Keypair, amount: u64) -> TxResult {
        let q = self.lp_quote(&lp.pubkey(), QUOTE_LP_DEPOSIT, amount, self.book_lp_price(), self.now());
        let ixs = self.ixs_lp_deposit_at(&lp.pubkey(), amount, 0, Some(q));
        self.send(&ixs, lp, &[])
    }

    pub fn lp_withdraw(&mut self, lp: &Keypair, shares: u64) -> TxResult {
        let q = self.lp_quote(&lp.pubkey(), QUOTE_LP_WITHDRAW, shares, self.book_lp_price(), self.now());
        let ixs = self.ixs_lp_withdraw_at(&lp.pubkey(), shares, 0, Some(q));
        self.send(&ixs, lp, &[])
    }

    pub fn create_market_reduce_only(&mut self, source_id: &str, close_in: i64, reduce_only_before: i64) -> Pubkey {
        let operator = self.operator.insecure_clone();
        let close_ts = self.now() + close_in;
        let ix = self.ix_create_market_at(&operator.pubkey(), source_id, close_ts, close_ts - reduce_only_before);
        self.send(&[ix], &operator, &[]).expect("create_market");
        Self::market_address(source_id)
    }

    pub fn create_market(&mut self, source_id: &str, close_in: i64) -> Pubkey {
        let operator = self.operator.insecure_clone();
        let ix = self.ix_create_market(&operator.pubkey(), source_id, self.now() + close_in);
        self.send(&[ix], &operator, &[]).expect("create_market");
        Self::market_address(source_id)
    }

    pub fn open(
        &mut self,
        trader: &Keypair,
        market: &Pubkey,
        outcome: u8,
        margin_in: u64,
        leverage_bps: u32,
        price: u64,
    ) -> std::result::Result<Pubkey, FailedTransactionMetadata> {
        let nonce = self.next_nonce();
        let ixs = self.ixs_open(
            &trader.pubkey(),
            &trader.pubkey(),
            market,
            nonce,
            outcome,
            margin_in,
            leverage_bps,
            price,
            self.now(),
        );
        self.send(&ixs, trader, &[])?;
        Ok(Self::position_address(&trader.pubkey(), market, nonce))
    }

    pub fn close(&mut self, trader: &Keypair, position: &Pubkey, price: u64) -> TxResult {
        let ixs = self.ixs_close(&trader.pubkey(), position, price, self.now());
        self.send(&ixs, trader, &[])
    }

    pub fn liquidate(&mut self, position: &Pubkey, price: u64) -> TxResult {
        let operator = self.operator.insecure_clone();
        let pos = self.position_state(position);
        let snap = self.ix_snapshot_at(&pos.market, pos.outcome, price, self.now());
        let ix = self.ix_liquidate(&operator.pubkey(), position);
        self.send(&[snap, ix], &operator, &[])
    }

    pub fn deleverage(&mut self, position: &Pubkey, price: u64) -> TxResult {
        let operator = self.operator.insecure_clone();
        let pos = self.position_state(position);
        let snap = self.ix_snapshot_at(&pos.market, pos.outcome, price, self.now());
        let ix = self.ix_deleverage(&operator.pubkey(), position);
        self.send(&[snap, ix], &operator, &[])
    }

    pub fn close_market(&mut self, market: &Pubkey) -> TxResult {
        let operator = self.operator.insecure_clone();
        let ix = self.ix_close_market(&operator.pubkey(), market);
        self.send(&[ix], &operator, &[])
    }

    pub fn resolve(&mut self, market: &Pubkey, winning_outcome: u8, void: bool) -> TxResult {
        let operator = self.operator.insecure_clone();
        let mut ixs = Vec::new();
        let has_result = self.exists(&Self::market_risk_address(market)) && self.market_risk_state(market).phase.is_final();
        if !has_result {
            let (phase, mark) = match (void, winning_outcome) {
                (true, _) => (SourcePhase::Voided, [0, 0]),
                (false, 0) => (SourcePhase::ResolvedYes, [PRICE_SCALE, 0]),
                _ => (SourcePhase::ResolvedNo, [0, PRICE_SCALE]),
            };
            ixs.push(self.ix_push_snapshot(&operator.pubkey(), market, mark, mark, self.now(), phase));
        }
        ixs.push(self.ix_resolve_market(&operator.pubkey(), market));
        self.send(&ixs, &operator, &[])
    }

    pub fn settle(&mut self, settler: &Keypair, position: &Pubkey) -> TxResult {
        let ix = self.ix_settle(&settler.pubkey(), position);
        self.send(&[ix], settler, &[])
    }
}
