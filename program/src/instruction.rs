use borsh::{BorshDeserialize, BorshSerialize};

#[derive(BorshSerialize, BorshDeserialize, Debug, Clone)]
pub enum DeepCloneInstruction {
    /// 0. Initialize global protocol state.
    /// Enforces on-chain that `$DCLONE` mint has 8 decimals, exact hard cap (21,000,000),
    /// Mint Authority == None, and Freeze Authority == None.
    ///
    /// Accounts:
    /// 0. `[signer, writable]` authority (payer)
    /// 1. `[writable]` protocol_pda (seeds: ["protocol", dclone_mint])
    /// 2. `[]` dclone_mint
    /// 3. `[]` system_program
    InitializeProtocol {
        initial_create_cost: u64,
        halving_interval: u64,
        create_burn_bps: u16,
        trade_fee_bps: u16,
        dclone_min_supply_floor: u64,
        clone_token_supply: u64,
        clone_min_supply_floor: u64,
    },

    /// 1. Initialize a stablecoin <-> $DCLONE liquidity pool (e.g., USDC or USDT).
    ///
    /// Accounts:
    /// 0. `[signer, writable]` authority (payer & seed provider)
    /// 1. `[]` protocol_pda
    /// 2. `[]` stable_mint
    /// 3. `[]` dclone_mint
    /// 4. `[writable]` stable_pool_pda (seeds: ["stable_pool", protocol, stable_mint])
    /// 5. `[writable]` stable_vault_pda (seeds: ["stable_vault", stable_pool])
    /// 6. `[writable]` dclone_vault_pda (seeds: ["stable_dclone_vault", stable_pool])
    /// 7. `[writable]` authority_stable_ata
    /// 8. `[writable]` authority_dclone_ata
    /// 9. `[]` token_program
    /// 10. `[]` system_program
    /// 11. `[]` rent_sysvar
    InitializeStablePool {
        fee_bps: u16,
        initial_stable_amount: u64,
        initial_dclone_amount: u64,
    },

    /// 2. Swap USDC/USDT -> $DCLONE.
    ///
    /// Accounts:
    /// 0. `[signer]` user
    /// 1. `[]` protocol_pda
    /// 2. `[writable]` stable_pool_pda
    /// 3. `[writable]` stable_vault_pda
    /// 4. `[writable]` dclone_vault_pda
    /// 5. `[writable]` user_stable_ata
    /// 6. `[writable]` user_dclone_ata
    /// 7. `[]` token_program
    SwapStableForDclone {
        amount_in_stable: u64,
        min_out_dclone: u64,
    },

    /// 3. Swap $DCLONE -> USDC/USDT.
    ///
    /// Accounts:
    /// 0. `[signer]` user
    /// 1. `[]` protocol_pda
    /// 2. `[writable]` stable_pool_pda
    /// 3. `[writable]` stable_vault_pda
    /// 4. `[writable]` dclone_vault_pda
    /// 5. `[writable]` user_dclone_ata
    /// 6. `[writable]` user_stable_ata
    /// 7. `[]` token_program
    SwapDcloneForStable {
        amount_in_dclone: u64,
        min_out_stable: u64,
    },

    /// 4. Create a new AI Clone token with BTC-style halving creation cost.
    /// Burns `create_burn_bps` of creation `$DCLONE` (capped by floor), locks remainder permanently
    /// as initial clone pool liquidity, mints hard-capped Clone Token supply, and IMMEDIATELY revokes
    /// the Clone Token Mint Authority to `None`.
    ///
    /// Accounts:
    /// 0. `[signer, writable]` creator (payer)
    /// 1. `[writable]` protocol_pda
    /// 2. `[writable]` dclone_mint
    /// 3. `[writable]` creator_dclone_ata
    /// 4. `[writable]` clone_pool_pda (seeds: ["clone_pool", protocol, clone_id_hash])
    /// 5. `[writable]` clone_mint_pda (seeds: ["clone_mint", clone_pool])
    /// 6. `[writable]` clone_dclone_vault_pda (seeds: ["clone_dclone_vault", clone_pool])
    /// 7. `[writable]` clone_token_vault_pda (seeds: ["clone_token_vault", clone_pool])
    /// 8. `[writable]` creator_fee_vault_pda (seeds: ["clone_fee_vault", clone_pool])
    /// 9. `[]` token_program
    /// 10. `[]` system_program
    /// 11. `[]` rent_sysvar
    CreateCloneToken {
        clone_id_hash: [u8; 32],
        name: String,
        symbol: String,
        uri: String,
        access_threshold: u64,
    },

    /// 5. Buy a Clone Token using $DCLONE (1% fee: 50% creator, 50% $DCLONE burn with floor guard).
    ///
    /// Accounts:
    /// 0. `[signer]` buyer
    /// 1. `[writable]` protocol_pda
    /// 2. `[writable]` clone_pool_pda
    /// 3. `[writable]` dclone_mint
    /// 4. `[writable]` clone_dclone_vault_pda
    /// 5. `[writable]` clone_token_vault_pda
    /// 6. `[writable]` creator_fee_vault_pda
    /// 7. `[writable]` buyer_dclone_ata
    /// 8. `[writable]` buyer_clone_ata
    /// 9. `[]` token_program
    BuyCloneToken {
        amount_in_dclone: u64,
        min_out_clone: u64,
    },

    /// 6. Sell a Clone Token for $DCLONE (1% fee: 50% creator, 50% $DCLONE burn with floor guard).
    ///
    /// Accounts:
    /// 0. `[signer]` seller
    /// 1. `[writable]` protocol_pda
    /// 2. `[writable]` clone_pool_pda
    /// 3. `[writable]` dclone_mint
    /// 4. `[writable]` clone_dclone_vault_pda
    /// 5. `[writable]` clone_token_vault_pda
    /// 6. `[writable]` creator_fee_vault_pda
    /// 7. `[writable]` seller_clone_ata
    /// 8. `[writable]` seller_dclone_ata
    /// 9. `[]` token_program
    SellCloneToken {
        amount_in_clone: u64,
        min_out_dclone: u64,
    },

    /// 7. Pay `$DCLONE` for AI Clone usage (chat / voice / API):
    /// 70% creator revenue + 20% buyback & burn Clone Token (floor-guarded) + 10% burn $DCLONE (floor-guarded).
    ///
    /// Accounts:
    /// 0. `[signer]` payer
    /// 1. `[writable]` protocol_pda
    /// 2. `[writable]` clone_pool_pda
    /// 3. `[writable]` dclone_mint
    /// 4. `[writable]` clone_mint_pda
    /// 5. `[writable]` clone_dclone_vault_pda
    /// 6. `[writable]` clone_token_vault_pda
    /// 7. `[writable]` creator_fee_vault_pda
    /// 8. `[writable]` payer_dclone_ata
    /// 9. `[]` token_program
    PayForUsage {
        amount_dclone: u64,
    },

    /// 8. Creator withdraws accumulated `$DCLONE` fees from `creator_fee_vault_pda`.
    ///
    /// Accounts:
    /// 0. `[signer]` creator
    /// 1. `[]` clone_pool_pda
    /// 2. `[writable]` creator_fee_vault_pda
    /// 3. `[writable]` creator_dclone_ata
    /// 4. `[]` token_program
    ClaimCreatorFees,

    /// 9. Lock `$DCLONE` into a private-keyless BTC-style halving release vault PDA.
    ///
    /// Accounts:
    /// 0. `[signer, writable]` funder (payer)
    /// 1. `[]` protocol_pda
    /// 2. `[]` dclone_mint
    /// 3. `[]` beneficiary
    /// 4. `[writable]` halving_vault_pda (seeds: ["halving_vault", protocol, vault_id_hash])
    /// 5. `[writable]` halving_token_vault_pda (seeds: ["halving_token_vault", halving_vault])
    /// 6. `[writable]` funder_dclone_ata
    /// 7. `[]` token_program
    /// 8. `[]` system_program
    InitializeHalvingVault {
        vault_id_hash: [u8; 32],
        total_locked: u64,
        epoch_duration_secs: u64,
    },

    /// 10. Beneficiary claims only the BTC-halving vested portion unlocked so far.
    ///
    /// Accounts:
    /// 0. `[signer]` beneficiary
    /// 1. `[writable]` halving_vault_pda
    /// 2. `[writable]` halving_token_vault_pda
    /// 3. `[writable]` beneficiary_dclone_ata
    /// 4. `[]` token_program
    ClaimHalvingRelease,

    /// 11. Hand off HalvingVault beneficiary authority (e.g. to founder hardware wallet)
    /// without accelerating any locked tokens.
    ///
    /// Accounts:
    /// 0. `[signer]` current_beneficiary
    /// 1. `[writable]` halving_vault_pda
    /// 2. `[]` new_beneficiary
    TransferHalvingBeneficiary,
}
