
use anchor_lang::prelude::*;
use solana_instructions_sysvar::{load_current_index_checked, load_instruction_at_checked};

use crate::{constants::*, error::VaultError};

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct PriceQuote {
    pub program: Pubkey,
    pub action: u8,
    pub owner: Pubkey,
    pub market: Pubkey,
    pub position: Pubkey,
    pub outcome: u8,
    pub price: u64,
    pub max_size: u64,
    pub price_ts: i64,
    pub expiry: i64,
}

impl PriceQuote {
    pub fn message(&self) -> Result<Vec<u8>> {
        let mut m = QUOTE_DOMAIN.to_vec();
        self.serialize(&mut m).map_err(|_| error!(VaultError::QuoteMalformed))?;
        Ok(m)
    }
}

const OFFSETS_START: usize = 2;
const OFFSETS_LEN: usize = 14;
const THIS_INSTRUCTION: u16 = u16::MAX;

fn u16_at(data: &[u8], at: usize) -> Result<usize> {
    let b = data.get(at..at + 2).ok_or(error!(VaultError::QuoteMalformed))?;
    Ok(u16::from_le_bytes([b[0], b[1]]) as usize)
}

fn slice(data: &[u8], offset: usize, len: usize) -> Result<&[u8]> {
    data.get(offset..offset.checked_add(len).ok_or(error!(VaultError::QuoteMalformed))?)
        .ok_or(error!(VaultError::QuoteMalformed))
}

pub fn verify_quote(instructions: &AccountInfo, signer: &Pubkey, quote: &PriceQuote) -> Result<()> {
    let current = load_current_index_checked(instructions).map_err(|_| error!(VaultError::QuoteMissing))?;
    require!(current > 0, VaultError::QuoteMissing);
    let ix = load_instruction_at_checked(current as usize - 1, instructions)
        .map_err(|_| error!(VaultError::QuoteMissing))?;
    require_keys_eq!(ix.program_id, solana_sdk_ids::ed25519_program::ID, VaultError::QuoteMissing);
    let d = &ix.data;
    require!(d.len() >= OFFSETS_START + OFFSETS_LEN && d[0] == 1, VaultError::QuoteMalformed);
    let o = OFFSETS_START;
    let (sig_off, sig_ix) = (u16_at(d, o)?, u16_at(d, o + 2)?);
    let (key_off, key_ix) = (u16_at(d, o + 4)?, u16_at(d, o + 6)?);
    let (msg_off, msg_len, msg_ix) = (u16_at(d, o + 8)?, u16_at(d, o + 10)?, u16_at(d, o + 12)?);
    let this = THIS_INSTRUCTION as usize;
    require!(sig_ix == this && key_ix == this && msg_ix == this, VaultError::QuoteMalformed);
    slice(d, sig_off, 64)?;
    require!(slice(d, key_off, 32)? == signer.as_ref(), VaultError::QuoteWrongSigner);
    require!(slice(d, msg_off, msg_len)? == quote.message()?.as_slice(), VaultError::QuoteMismatch);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_quote_message_golden_bytes_match_the_typescript_mirror() {
        let q = PriceQuote {
            program: Pubkey::new_from_array([1; 32]),
            action: QUOTE_OPEN,
            owner: Pubkey::new_from_array([2; 32]),
            market: Pubkey::new_from_array([3; 32]),
            position: Pubkey::new_from_array([4; 32]),
            outcome: 1,
            price: 412_500,
            max_size: 400_000_000,
            price_ts: 1_764_720_000,
            expiry: 1_764_720_015,
        };
        let m = q.message().unwrap();
        assert_eq!(m.len(), QUOTE_DOMAIN.len() + 32 * 4 + 1 + 1 + 8 * 4);
        let hex: String = m.iter().map(|b| format!("{b:02x}")).collect();
        let expected = String::new()
            + "736f6c707265643a71756f74653a7631"
            + &"01".repeat(32)
            + "00"
            + &"02".repeat(32)
            + &"03".repeat(32)
            + &"04".repeat(32)
            + "01"
            + "544b060000000000"
            + "0084d71700000000"
            + "807d2f6900000000"
            + "8f7d2f6900000000";
        assert_eq!(hex, expected);
    }
}
