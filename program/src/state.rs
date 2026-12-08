use borsh::{BorshDeserialize, BorshSerialize};
use solana_program::{program_error::ProgramError, pubkey::Pubkey};

use crate::error::DeepCloneError;

pub const PROTOCOL_SEED: &[u8] = b"protocol";
pub const CLONE_POOL_SEED: &[u8] = b"clone_pool";
pub const CLONE_MINT_SEED: &[u8] = b"clone_mint";
pub const CLONE_DCLONE_VAULT_SEED: &[u8] = b"clone_dclone_vault";
pub const CLONE_TOKEN_VAULT_SEED: &[u8] = b"clone_token_vault";
pub const CLONE_FEE_VAULT_SEED: &[u8] = b"clone_fee_vault";
pub const STABLE_POOL_SEED: &[u8] = b"stable_pool";
pub const STABLE_VAULT_SEED: &[u8] = b"stable_vault";
pub const STABLE_DCLONE_VAULT_SEED: &[u8] = b"stable_dclone_vault";
pub const HALVING_VAULT_SEED: &[u8] = b"halving_vault";
pub const HALVING_TOKEN_VAULT_SEED: &[u8] = b"halving_token_vault";

pub const DISC_PROTOCOL: [u8; 8] = *b"DC_PROTO";
pub const DISC_CLONE_POOL: [u8; 8] = *b"DC_CLONE";
pub const DISC_STABLE_POOL: [u8; 8] = *b"DC_STABL";
pub const DISC_HALVING_VAULT: [u8; 8] = *b"DC_HVLT1";

pub const MAX_NAME_LEN: usize = 32;
pub const MAX_SYMBOL_LEN: usize = 12;
pub const MAX_URI_LEN: usize = 128;

#[derive(BorshSerialize, BorshDeserialize, Debug, Clone)]
pub struct ProtocolState {
    pub bump: u8,
    pub authority: Pubkey,
    pub dclone_mint: Pubkey,
    pub initial_create_cost: u64,
    pub halving_interval: u64,
    pub create_burn_bps: u16,
    pub trade_fee_bps: u16,
    pub usage_creator_bps: u16,
    pub usage_clone_burn_bps: u16,
    pub usage_dclone_burn_bps: u16,
    pub dclone_min_supply_floor: u64,
    pub clone_token_supply: u64,
    pub clone_min_supply_floor: u64,
    pub total_clones: u64,
    pub total_dclone_locked: u64,
    pub total_dclone_burned: u64,
    pub total_usage_calls: u64,
}

impl ProtocolState {
    pub const SPACE: usize = 8 + 1 + 32 + 32 + (8 * 9) + (2 * 5) + 32;

    pub fn unpack(data: &[u8]) -> Result<Self, ProgramError> {
        if data.len() < 8 || data[..8] != DISC_PROTOCOL {
            return Err(DeepCloneError::InvalidAccountData.into());
        }
        let mut slice = &data[8..];
        Self::deserialize(&mut slice).map_err(|_| DeepCloneError::InvalidAccountData.into())
    }

    pub fn pack(&self, dst: &mut [u8]) -> Result<(), ProgramError> {
        if dst.len() < Self::SPACE {
            return Err(DeepCloneError::InvalidAccountData.into());
        }
        dst.fill(0);
        dst[..8].copy_from_slice(&DISC_PROTOCOL);
        let bytes = borsh::to_vec(self).map_err(|_| DeepCloneError::InvalidAccountData)?;
        if 8 + bytes.len() > dst.len() {
            return Err(DeepCloneError::InvalidAccountData.into());
        }
        dst[8..8 + bytes.len()].copy_from_slice(&bytes);
        Ok(())
    }
}

#[derive(BorshSerialize, BorshDeserialize, Debug, Clone)]
pub struct ClonePool {
    pub bump: u8,
    pub protocol: Pubkey,
    pub creator: Pubkey,
    pub clone_id_hash: [u8; 32],
    pub clone_index: u64,
    pub clone_mint: Pubkey,
    pub dclone_vault: Pubkey,
    pub clone_vault: Pubkey,
    pub creator_fee_vault: Pubkey,
    pub access_threshold: u64,
    pub name: String,
    pub symbol: String,
    pub uri: String,
    pub dclone_locked_at_creation: u64,
    pub dclone_burned_at_creation: u64,
    pub total_volume_dclone: u64,
    pub total_usage_calls: u64,
    pub total_usage_dclone: u64,
    pub total_clone_burned: u64,
    pub total_dclone_burned: u64,
    pub total_creator_fees_earned: u64,
}

impl ClonePool {
    pub const SPACE: usize = 8
        + 1
        + (32 * 7)
        + (8 * 10)
        + (4 + MAX_NAME_LEN)
        + (4 + MAX_SYMBOL_LEN)
        + (4 + MAX_URI_LEN)
        + 32;

    pub fn unpack(data: &[u8]) -> Result<Self, ProgramError> {
        if data.len() < 8 || data[..8] != DISC_CLONE_POOL {
            return Err(DeepCloneError::InvalidAccountData.into());
        }
        let mut slice = &data[8..];
        Self::deserialize(&mut slice).map_err(|_| DeepCloneError::InvalidAccountData.into())
    }

    pub fn pack(&self, dst: &mut [u8]) -> Result<(), ProgramError> {
        if dst.len() < Self::SPACE {
            return Err(DeepCloneError::InvalidAccountData.into());
        }
        dst.fill(0);
        dst[..8].copy_from_slice(&DISC_CLONE_POOL);
        let bytes = borsh::to_vec(self).map_err(|_| DeepCloneError::InvalidAccountData)?;
        if 8 + bytes.len() > dst.len() {
            return Err(DeepCloneError::InvalidAccountData.into());
        }
        dst[8..8 + bytes.len()].copy_from_slice(&bytes);
        Ok(())
    }
}

#[derive(BorshSerialize, BorshDeserialize, Debug, Clone)]
pub struct StablePool {
    pub bump: u8,
    pub protocol: Pubkey,
    pub stable_mint: Pubkey,
    pub stable_vault: Pubkey,
    pub dclone_vault: Pubkey,
    pub fee_bps: u16,
    pub total_volume_stable: u64,
}

impl StablePool {
    pub const SPACE: usize = 8 + 1 + (32 * 4) + 2 + 8 + 32;

    pub fn unpack(data: &[u8]) -> Result<Self, ProgramError> {
        if data.len() < 8 || data[..8] != DISC_STABLE_POOL {
            return Err(DeepCloneError::InvalidAccountData.into());
        }
        let mut slice = &data[8..];
        Self::deserialize(&mut slice).map_err(|_| DeepCloneError::InvalidAccountData.into())
    }

    pub fn pack(&self, dst: &mut [u8]) -> Result<(), ProgramError> {
        if dst.len() < Self::SPACE {
            return Err(DeepCloneError::InvalidAccountData.into());
        }
        dst.fill(0);
        dst[..8].copy_from_slice(&DISC_STABLE_POOL);
        let bytes = borsh::to_vec(self).map_err(|_| DeepCloneError::InvalidAccountData)?;
        if 8 + bytes.len() > dst.len() {
            return Err(DeepCloneError::InvalidAccountData.into());
        }
        dst[8..8 + bytes.len()].copy_from_slice(&bytes);
        Ok(())
    }
}

/// Private-keyless BTC-style 4-year halving lock vault PDA.
/// Locked `$DCLONE` can only be released along the immutable Bitcoin halving curve.
#[derive(BorshSerialize, BorshDeserialize, Debug, Clone)]
pub struct HalvingVault {
    pub bump: u8,
    pub protocol: Pubkey,
    pub beneficiary: Pubkey,
    pub vault_id_hash: [u8; 32],
    pub token_vault: Pubkey,
    pub total_locked: u64,
    pub total_released: u64,
    pub start_timestamp: i64,
    pub epoch_duration_secs: u64,
}

impl HalvingVault {
    pub const SPACE: usize = 8 + 1 + (32 * 4) + (8 * 4) + 32;

    pub fn unpack(data: &[u8]) -> Result<Self, ProgramError> {
        if data.len() < 8 || data[..8] != DISC_HALVING_VAULT {
            return Err(DeepCloneError::InvalidAccountData.into());
        }
        let mut slice = &data[8..];
        Self::deserialize(&mut slice).map_err(|_| DeepCloneError::InvalidAccountData.into())
    }

    pub fn pack(&self, dst: &mut [u8]) -> Result<(), ProgramError> {
        if dst.len() < Self::SPACE {
            return Err(DeepCloneError::InvalidAccountData.into());
        }
        dst.fill(0);
        dst[..8].copy_from_slice(&DISC_HALVING_VAULT);
        let bytes = borsh::to_vec(self).map_err(|_| DeepCloneError::InvalidAccountData)?;
        if 8 + bytes.len() > dst.len() {
            return Err(DeepCloneError::InvalidAccountData.into());
        }
        dst[8..8 + bytes.len()].copy_from_slice(&bytes);
        Ok(())
    }
}
