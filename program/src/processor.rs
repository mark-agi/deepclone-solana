use borsh::BorshDeserialize;
use solana_program::{
    account_info::{next_account_info, AccountInfo},
    clock::Clock,
    entrypoint::ProgramResult,
    msg,
    program::{invoke, invoke_signed},
    program_option::COption,
    program_pack::Pack,
    pubkey::Pubkey,
    rent::Rent,
    system_instruction,
    sysvar::Sysvar,
};
use spl_token::{
    instruction::{self as token_ix, AuthorityType},
    state::{Account as TokenAccount, Mint},
};

use crate::{
    error::DeepCloneError,
    instruction::DeepCloneInstruction,
    math::{
        compute_asymptotic_tail_burn, compute_creation_cost, compute_halving_vested,
        constant_product_out, split_bps, DCLONE_DECIMALS, DCLONE_GENESIS_SUPPLY,
    },
    state::{
        ClonePool, HalvingVault, ProtocolState, StablePool, CLONE_DCLONE_VAULT_SEED,
        CLONE_FEE_VAULT_SEED, CLONE_MINT_SEED, CLONE_POOL_SEED, CLONE_TOKEN_VAULT_SEED,
        HALVING_TOKEN_VAULT_SEED, HALVING_VAULT_SEED, MAX_NAME_LEN, MAX_SYMBOL_LEN, MAX_URI_LEN,
        PROTOCOL_SEED, STABLE_DCLONE_VAULT_SEED, STABLE_POOL_SEED, STABLE_VAULT_SEED,
    },
};

pub fn process_instruction(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    instruction_data: &[u8],
) -> ProgramResult {
    let ix = DeepCloneInstruction::try_from_slice(instruction_data)
        .map_err(|_| DeepCloneError::InvalidInstruction)?;

    match ix {
        DeepCloneInstruction::InitializeProtocol {
            initial_create_cost,
            halving_interval,
            create_burn_bps,
            trade_fee_bps,
            dclone_min_supply_floor,
            clone_token_supply,
            clone_min_supply_floor,
        } => process_initialize_protocol(
            program_id,
            accounts,
            initial_create_cost,
            halving_interval,
            create_burn_bps,
            trade_fee_bps,
            dclone_min_supply_floor,
            clone_token_supply,
            clone_min_supply_floor,
        ),
        DeepCloneInstruction::InitializeStablePool {
            fee_bps,
            initial_stable_amount,
            initial_dclone_amount,
        } => process_initialize_stable_pool(
            program_id,
            accounts,
            fee_bps,
            initial_stable_amount,
            initial_dclone_amount,
        ),
        DeepCloneInstruction::SwapStableForDclone {
            amount_in_stable,
            min_out_dclone,
        } => process_swap_stable_for_dclone(program_id, accounts, amount_in_stable, min_out_dclone),
        DeepCloneInstruction::SwapDcloneForStable {
            amount_in_dclone,
            min_out_stable,
        } => process_swap_dclone_for_stable(program_id, accounts, amount_in_dclone, min_out_stable),
        DeepCloneInstruction::CreateCloneToken {
            clone_id_hash,
            name,
            symbol,
            uri,
            access_threshold,
        } => process_create_clone_token(
            program_id,
            accounts,
            clone_id_hash,
            name,
            symbol,
            uri,
            access_threshold,
        ),
        DeepCloneInstruction::BuyCloneToken {
            amount_in_dclone,
            min_out_clone,
        } => process_buy_clone_token(program_id, accounts, amount_in_dclone, min_out_clone),
        DeepCloneInstruction::SellCloneToken {
            amount_in_clone,
            min_out_dclone,
        } => process_sell_clone_token(program_id, accounts, amount_in_clone, min_out_dclone),
        DeepCloneInstruction::PayForUsage { amount_dclone } => {
            process_pay_for_usage(program_id, accounts, amount_dclone)
        }
        DeepCloneInstruction::ClaimCreatorFees => process_claim_creator_fees(program_id, accounts),
        DeepCloneInstruction::InitializeHalvingVault {
            vault_id_hash,
            total_locked,
            epoch_duration_secs,
        } => process_initialize_halving_vault(
            program_id,
            accounts,
            vault_id_hash,
            total_locked,
            epoch_duration_secs,
        ),
        DeepCloneInstruction::ClaimHalvingRelease => {
            process_claim_halving_release(program_id, accounts)
        }
        DeepCloneInstruction::TransferHalvingBeneficiary => {
            process_transfer_halving_beneficiary(program_id, accounts)
        }
    }
}

fn assert_token_program(account: &AccountInfo) -> ProgramResult {
    if account.key != &spl_token::id() {
        return Err(DeepCloneError::InvalidTokenAccount.into());
    }
    Ok(())
}

fn unpack_mint(account: &AccountInfo) -> Result<Mint, solana_program::program_error::ProgramError> {
    if account.owner != &spl_token::id() {
        return Err(DeepCloneError::InvalidTokenAccount.into());
    }
    Mint::unpack(&account.try_borrow_data()?).map_err(|_| DeepCloneError::InvalidTokenAccount.into())
}

fn unpack_token_account(
    account: &AccountInfo,
    expected_mint: &Pubkey,
    expected_owner: Option<&Pubkey>,
) -> Result<TokenAccount, solana_program::program_error::ProgramError> {
    if account.owner != &spl_token::id() {
        return Err(DeepCloneError::InvalidTokenAccount.into());
    }
    let parsed = TokenAccount::unpack(&account.try_borrow_data()?)
        .map_err(|_| DeepCloneError::InvalidTokenAccount)?;
    if &parsed.mint != expected_mint {
        return Err(DeepCloneError::InvalidTokenAccount.into());
    }
    if let Some(owner) = expected_owner {
        if &parsed.owner != owner {
            return Err(DeepCloneError::InvalidTokenAccount.into());
        }
    }
    Ok(parsed)
}

/// Uses SPL Token `initialize_account3` (no rent sysvar or owner AccountInfo required).
fn create_pda_token_account_v3<'a>(
    payer: &AccountInfo<'a>,
    vault: &AccountInfo<'a>,
    mint: &AccountInfo<'a>,
    owner_key: &Pubkey,
    token_program: &AccountInfo<'a>,
    system_program: &AccountInfo<'a>,
    vault_seeds: &[&[u8]],
) -> ProgramResult {
    let rent = Rent::get()?;
    let lamports = rent.minimum_balance(TokenAccount::LEN);
    invoke_signed(
        &system_instruction::create_account(
            payer.key,
            vault.key,
            lamports,
            TokenAccount::LEN as u64,
            token_program.key,
        ),
        &[payer.clone(), vault.clone(), system_program.clone()],
        &[vault_seeds],
    )?;
    invoke(
        &token_ix::initialize_account3(token_program.key, vault.key, mint.key, owner_key)?,
        &[vault.clone(), mint.clone(), token_program.clone()],
    )
}

#[allow(clippy::too_many_arguments)]
fn process_initialize_protocol(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    initial_create_cost: u64,
    halving_interval: u64,
    create_burn_bps: u16,
    trade_fee_bps: u16,
    dclone_min_supply_floor: u64,
    clone_token_supply: u64,
    clone_min_supply_floor: u64,
) -> ProgramResult {
    let acc = &mut accounts.iter();
    let authority = next_account_info(acc)?;
    let protocol_pda = next_account_info(acc)?;
    let dclone_mint_acc = next_account_info(acc)?;
    let system_program = next_account_info(acc)?;

    if !authority.is_signer {
        return Err(DeepCloneError::Unauthorized.into());
    }
    if initial_create_cost == 0
        || halving_interval == 0
        || create_burn_bps > 5_000
        || trade_fee_bps > 500
        || clone_token_supply == 0
        || clone_min_supply_floor >= clone_token_supply
    {
        return Err(DeepCloneError::InvalidParameter.into());
    }

    // BTC-GRADE SCARCITY GATE:
    // Protocol refuses to initialize unless $DCLONE mint is ALREADY provably hard-capped at 21,000,000,
    // 8 decimals, with BOTH Mint Authority and Freeze Authority permanently revoked (COption::None).
    let dclone_mint = unpack_mint(dclone_mint_acc)?;
    if dclone_mint.decimals != DCLONE_DECIMALS
        || dclone_mint.supply != DCLONE_GENESIS_SUPPLY
        || dclone_mint.mint_authority != COption::None
        || dclone_mint.freeze_authority != COption::None
    {
        msg!(
            "Genesis mint rejected: decimals={}, supply={}, mint_auth={:?}, freeze_auth={:?}",
            dclone_mint.decimals,
            dclone_mint.supply,
            dclone_mint.mint_authority,
            dclone_mint.freeze_authority
        );
        return Err(DeepCloneError::InvalidGenesisMint.into());
    }
    if dclone_min_supply_floor == 0 || dclone_min_supply_floor >= dclone_mint.supply {
        return Err(DeepCloneError::InvalidParameter.into());
    }

    let (expected_pda, bump) =
        Pubkey::find_program_address(&[PROTOCOL_SEED, dclone_mint_acc.key.as_ref()], program_id);
    if protocol_pda.key != &expected_pda {
        return Err(DeepCloneError::InvalidPda.into());
    }
    if !protocol_pda.data_is_empty() {
        return Err(DeepCloneError::AlreadyInitialized.into());
    }

    let rent = Rent::get()?;
    let lamports = rent.minimum_balance(ProtocolState::SPACE);
    invoke_signed(
        &system_instruction::create_account(
            authority.key,
            protocol_pda.key,
            lamports,
            ProtocolState::SPACE as u64,
            program_id,
        ),
        &[authority.clone(), protocol_pda.clone(), system_program.clone()],
        &[&[PROTOCOL_SEED, dclone_mint_acc.key.as_ref(), &[bump]]],
    )?;

    let state = ProtocolState {
        bump,
        authority: *authority.key,
        dclone_mint: *dclone_mint_acc.key,
        initial_create_cost,
        halving_interval,
        create_burn_bps,
        trade_fee_bps,
        usage_creator_bps: 7_000,
        usage_clone_burn_bps: 2_000,
        usage_dclone_burn_bps: 1_000,
        dclone_min_supply_floor,
        clone_token_supply,
        clone_min_supply_floor,
        total_clones: 0,
        total_dclone_locked: 0,
        total_dclone_burned: 0,
        total_usage_calls: 0,
    };
    state.pack(&mut protocol_pda.try_borrow_mut_data()?)?;
    msg!(
        "DeepClone Protocol initialized: 21M $DCLONE verified non-mintable & non-freezable, floor={}",
        dclone_min_supply_floor
    );
    Ok(())
}

fn process_initialize_stable_pool(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    fee_bps: u16,
    initial_stable_amount: u64,
    initial_dclone_amount: u64,
) -> ProgramResult {
    let acc = &mut accounts.iter();
    let authority = next_account_info(acc)?;
    let protocol_pda = next_account_info(acc)?;
    let stable_mint_acc = next_account_info(acc)?;
    let dclone_mint_acc = next_account_info(acc)?;
    let stable_pool_pda = next_account_info(acc)?;
    let stable_vault_pda = next_account_info(acc)?;
    let dclone_vault_pda = next_account_info(acc)?;
    let authority_stable_ata = next_account_info(acc)?;
    let authority_dclone_ata = next_account_info(acc)?;
    let token_program = next_account_info(acc)?;
    let system_program = next_account_info(acc)?;
    let _rent_sysvar = next_account_info(acc)?;

    if !authority.is_signer {
        return Err(DeepCloneError::Unauthorized.into());
    }
    assert_token_program(token_program)?;
    if fee_bps > 300 || initial_stable_amount == 0 || initial_dclone_amount == 0 {
        return Err(DeepCloneError::InvalidParameter.into());
    }

    if protocol_pda.owner != program_id {
        return Err(DeepCloneError::InvalidPda.into());
    }
    let protocol = ProtocolState::unpack(&protocol_pda.try_borrow_data()?)?;
    if &protocol.authority != authority.key || &protocol.dclone_mint != dclone_mint_acc.key {
        return Err(DeepCloneError::Unauthorized.into());
    }
    let _ = unpack_mint(stable_mint_acc)?;
    let _ = unpack_token_account(authority_stable_ata, stable_mint_acc.key, Some(authority.key))?;
    let _ = unpack_token_account(authority_dclone_ata, dclone_mint_acc.key, Some(authority.key))?;

    let (expected_pool, pool_bump) = Pubkey::find_program_address(
        &[STABLE_POOL_SEED, protocol_pda.key.as_ref(), stable_mint_acc.key.as_ref()],
        program_id,
    );
    if stable_pool_pda.key != &expected_pool {
        return Err(DeepCloneError::InvalidPda.into());
    }
    if !stable_pool_pda.data_is_empty() {
        return Err(DeepCloneError::AlreadyInitialized.into());
    }

    let (expected_stable_vault, stable_vault_bump) = Pubkey::find_program_address(
        &[STABLE_VAULT_SEED, stable_pool_pda.key.as_ref()],
        program_id,
    );
    let (expected_dclone_vault, dclone_vault_bump) = Pubkey::find_program_address(
        &[STABLE_DCLONE_VAULT_SEED, stable_pool_pda.key.as_ref()],
        program_id,
    );
    if stable_vault_pda.key != &expected_stable_vault
        || dclone_vault_pda.key != &expected_dclone_vault
    {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let rent = Rent::get()?;
    invoke_signed(
        &system_instruction::create_account(
            authority.key,
            stable_pool_pda.key,
            rent.minimum_balance(StablePool::SPACE),
            StablePool::SPACE as u64,
            program_id,
        ),
        &[authority.clone(), stable_pool_pda.clone(), system_program.clone()],
        &[&[
            STABLE_POOL_SEED,
            protocol_pda.key.as_ref(),
            stable_mint_acc.key.as_ref(),
            &[pool_bump],
        ]],
    )?;

    create_pda_token_account_v3(
        authority,
        stable_vault_pda,
        stable_mint_acc,
        stable_pool_pda.key,
        token_program,
        system_program,
        &[STABLE_VAULT_SEED, stable_pool_pda.key.as_ref(), &[stable_vault_bump]],
    )?;

    create_pda_token_account_v3(
        authority,
        dclone_vault_pda,
        dclone_mint_acc,
        stable_pool_pda.key,
        token_program,
        system_program,
        &[
            STABLE_DCLONE_VAULT_SEED,
            stable_pool_pda.key.as_ref(),
            &[dclone_vault_bump],
        ],
    )?;

    // Seed initial liquidity
    invoke(
        &token_ix::transfer(
            token_program.key,
            authority_stable_ata.key,
            stable_vault_pda.key,
            authority.key,
            &[],
            initial_stable_amount,
        )?,
        &[
            authority_stable_ata.clone(),
            stable_vault_pda.clone(),
            authority.clone(),
            token_program.clone(),
        ],
    )?;
    invoke(
        &token_ix::transfer(
            token_program.key,
            authority_dclone_ata.key,
            dclone_vault_pda.key,
            authority.key,
            &[],
            initial_dclone_amount,
        )?,
        &[
            authority_dclone_ata.clone(),
            dclone_vault_pda.clone(),
            authority.clone(),
            token_program.clone(),
        ],
    )?;

    let pool = StablePool {
        bump: pool_bump,
        protocol: *protocol_pda.key,
        stable_mint: *stable_mint_acc.key,
        stable_vault: *stable_vault_pda.key,
        dclone_vault: *dclone_vault_pda.key,
        fee_bps,
        total_volume_stable: 0,
    };
    pool.pack(&mut stable_pool_pda.try_borrow_mut_data()?)?;
    msg!(
        "StablePool initialized: stable_seed={}, dclone_seed={}",
        initial_stable_amount,
        initial_dclone_amount
    );
    Ok(())
}

fn process_swap_stable_for_dclone(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    amount_in_stable: u64,
    min_out_dclone: u64,
) -> ProgramResult {
    let acc = &mut accounts.iter();
    let user = next_account_info(acc)?;
    let protocol_pda = next_account_info(acc)?;
    let stable_pool_pda = next_account_info(acc)?;
    let stable_vault_pda = next_account_info(acc)?;
    let dclone_vault_pda = next_account_info(acc)?;
    let user_stable_ata = next_account_info(acc)?;
    let user_dclone_ata = next_account_info(acc)?;
    let token_program = next_account_info(acc)?;

    if !user.is_signer {
        return Err(DeepCloneError::Unauthorized.into());
    }
    assert_token_program(token_program)?;
    if protocol_pda.owner != program_id || stable_pool_pda.owner != program_id {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let protocol = ProtocolState::unpack(&protocol_pda.try_borrow_data()?)?;
    let mut pool = StablePool::unpack(&stable_pool_pda.try_borrow_data()?)?;
    if &pool.protocol != protocol_pda.key
        || &pool.stable_vault != stable_vault_pda.key
        || &pool.dclone_vault != dclone_vault_pda.key
    {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let stable_vault =
        unpack_token_account(stable_vault_pda, &pool.stable_mint, Some(stable_pool_pda.key))?;
    let dclone_vault =
        unpack_token_account(dclone_vault_pda, &protocol.dclone_mint, Some(stable_pool_pda.key))?;
    let _ = unpack_token_account(user_stable_ata, &pool.stable_mint, Some(user.key))?;
    let _ = unpack_token_account(user_dclone_ata, &protocol.dclone_mint, Some(user.key))?;

    let fee = split_bps(amount_in_stable, pool.fee_bps)?;
    let net_in = amount_in_stable
        .checked_sub(fee)
        .ok_or(DeepCloneError::MathOverflow)?;
    let dclone_out = constant_product_out(net_in, stable_vault.amount, dclone_vault.amount)?;
    if dclone_out < min_out_dclone {
        return Err(DeepCloneError::SlippageExceeded.into());
    }

    // Transfer full amount_in_stable (including LP fee retained in pool)
    invoke(
        &token_ix::transfer(
            token_program.key,
            user_stable_ata.key,
            stable_vault_pda.key,
            user.key,
            &[],
            amount_in_stable,
        )?,
        &[
            user_stable_ata.clone(),
            stable_vault_pda.clone(),
            user.clone(),
            token_program.clone(),
        ],
    )?;

    let pool_seeds = &[
        STABLE_POOL_SEED,
        protocol_pda.key.as_ref(),
        pool.stable_mint.as_ref(),
        &[pool.bump],
    ];
    invoke_signed(
        &token_ix::transfer(
            token_program.key,
            dclone_vault_pda.key,
            user_dclone_ata.key,
            stable_pool_pda.key,
            &[],
            dclone_out,
        )?,
        &[
            dclone_vault_pda.clone(),
            user_dclone_ata.clone(),
            stable_pool_pda.clone(),
            token_program.clone(),
        ],
        &[pool_seeds],
    )?;

    pool.total_volume_stable = pool
        .total_volume_stable
        .checked_add(amount_in_stable)
        .ok_or(DeepCloneError::MathOverflow)?;
    pool.pack(&mut stable_pool_pda.try_borrow_mut_data()?)?;
    msg!(
        "Swapped stable={} -> dclone={}",
        amount_in_stable,
        dclone_out
    );
    Ok(())
}

fn process_swap_dclone_for_stable(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    amount_in_dclone: u64,
    min_out_stable: u64,
) -> ProgramResult {
    let acc = &mut accounts.iter();
    let user = next_account_info(acc)?;
    let protocol_pda = next_account_info(acc)?;
    let stable_pool_pda = next_account_info(acc)?;
    let stable_vault_pda = next_account_info(acc)?;
    let dclone_vault_pda = next_account_info(acc)?;
    let user_dclone_ata = next_account_info(acc)?;
    let user_stable_ata = next_account_info(acc)?;
    let token_program = next_account_info(acc)?;

    if !user.is_signer {
        return Err(DeepCloneError::Unauthorized.into());
    }
    assert_token_program(token_program)?;
    if protocol_pda.owner != program_id || stable_pool_pda.owner != program_id {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let protocol = ProtocolState::unpack(&protocol_pda.try_borrow_data()?)?;
    let mut pool = StablePool::unpack(&stable_pool_pda.try_borrow_data()?)?;
    if &pool.protocol != protocol_pda.key
        || &pool.stable_vault != stable_vault_pda.key
        || &pool.dclone_vault != dclone_vault_pda.key
    {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let stable_vault =
        unpack_token_account(stable_vault_pda, &pool.stable_mint, Some(stable_pool_pda.key))?;
    let dclone_vault =
        unpack_token_account(dclone_vault_pda, &protocol.dclone_mint, Some(stable_pool_pda.key))?;
    let _ = unpack_token_account(user_dclone_ata, &protocol.dclone_mint, Some(user.key))?;
    let _ = unpack_token_account(user_stable_ata, &pool.stable_mint, Some(user.key))?;

    let fee = split_bps(amount_in_dclone, pool.fee_bps)?;
    let net_in = amount_in_dclone
        .checked_sub(fee)
        .ok_or(DeepCloneError::MathOverflow)?;
    let stable_out = constant_product_out(net_in, dclone_vault.amount, stable_vault.amount)?;
    if stable_out < min_out_stable {
        return Err(DeepCloneError::SlippageExceeded.into());
    }

    invoke(
        &token_ix::transfer(
            token_program.key,
            user_dclone_ata.key,
            dclone_vault_pda.key,
            user.key,
            &[],
            amount_in_dclone,
        )?,
        &[
            user_dclone_ata.clone(),
            dclone_vault_pda.clone(),
            user.clone(),
            token_program.clone(),
        ],
    )?;

    let pool_seeds = &[
        STABLE_POOL_SEED,
        protocol_pda.key.as_ref(),
        pool.stable_mint.as_ref(),
        &[pool.bump],
    ];
    invoke_signed(
        &token_ix::transfer(
            token_program.key,
            stable_vault_pda.key,
            user_stable_ata.key,
            stable_pool_pda.key,
            &[],
            stable_out,
        )?,
        &[
            stable_vault_pda.clone(),
            user_stable_ata.clone(),
            stable_pool_pda.clone(),
            token_program.clone(),
        ],
        &[pool_seeds],
    )?;

    pool.total_volume_stable = pool
        .total_volume_stable
        .checked_add(stable_out)
        .ok_or(DeepCloneError::MathOverflow)?;
    pool.pack(&mut stable_pool_pda.try_borrow_mut_data()?)?;
    msg!(
        "Swapped dclone={} -> stable={}",
        amount_in_dclone,
        stable_out
    );
    Ok(())
}

fn process_create_clone_token(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    clone_id_hash: [u8; 32],
    name: String,
    symbol: String,
    uri: String,
    access_threshold: u64,
) -> ProgramResult {
    let acc = &mut accounts.iter();
    let creator = next_account_info(acc)?;
    let protocol_pda = next_account_info(acc)?;
    let dclone_mint_acc = next_account_info(acc)?;
    let creator_dclone_ata = next_account_info(acc)?;
    let clone_pool_pda = next_account_info(acc)?;
    let clone_mint_pda = next_account_info(acc)?;
    let clone_dclone_vault_pda = next_account_info(acc)?;
    let clone_token_vault_pda = next_account_info(acc)?;
    let creator_fee_vault_pda = next_account_info(acc)?;
    let token_program = next_account_info(acc)?;
    let system_program = next_account_info(acc)?;
    let _rent_sysvar = next_account_info(acc)?;

    if !creator.is_signer {
        return Err(DeepCloneError::Unauthorized.into());
    }
    assert_token_program(token_program)?;
    if name.is_empty()
        || name.len() > MAX_NAME_LEN
        || symbol.is_empty()
        || symbol.len() > MAX_SYMBOL_LEN
        || uri.len() > MAX_URI_LEN
    {
        return Err(DeepCloneError::MetadataTooLong.into());
    }
    if protocol_pda.owner != program_id {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let mut protocol = ProtocolState::unpack(&protocol_pda.try_borrow_data()?)?;
    if &protocol.dclone_mint != dclone_mint_acc.key {
        return Err(DeepCloneError::InvalidTokenAccount.into());
    }
    let dclone_mint = unpack_mint(dclone_mint_acc)?;
    let _ = unpack_token_account(creator_dclone_ata, dclone_mint_acc.key, Some(creator.key))?;

    // Verify all PDAs
    let (expected_pool, pool_bump) = Pubkey::find_program_address(
        &[CLONE_POOL_SEED, protocol_pda.key.as_ref(), &clone_id_hash],
        program_id,
    );
    if clone_pool_pda.key != &expected_pool {
        return Err(DeepCloneError::InvalidPda.into());
    }
    if !clone_pool_pda.data_is_empty() {
        return Err(DeepCloneError::AlreadyInitialized.into());
    }

    let (expected_mint, mint_bump) =
        Pubkey::find_program_address(&[CLONE_MINT_SEED, clone_pool_pda.key.as_ref()], program_id);
    let (expected_dclone_vault, dclone_vault_bump) = Pubkey::find_program_address(
        &[CLONE_DCLONE_VAULT_SEED, clone_pool_pda.key.as_ref()],
        program_id,
    );
    let (expected_token_vault, token_vault_bump) = Pubkey::find_program_address(
        &[CLONE_TOKEN_VAULT_SEED, clone_pool_pda.key.as_ref()],
        program_id,
    );
    let (expected_fee_vault, fee_vault_bump) = Pubkey::find_program_address(
        &[CLONE_FEE_VAULT_SEED, clone_pool_pda.key.as_ref()],
        program_id,
    );
    if clone_mint_pda.key != &expected_mint
        || clone_dclone_vault_pda.key != &expected_dclone_vault
        || clone_token_vault_pda.key != &expected_token_vault
        || creator_fee_vault_pda.key != &expected_fee_vault
    {
        return Err(DeepCloneError::InvalidPda.into());
    }

    // 1. Compute BTC-style halving creation cost + floor-guarded burn
    let required_cost = compute_creation_cost(
        protocol.initial_create_cost,
        protocol.halving_interval,
        protocol.total_clones,
    )?;
    let requested_burn = split_bps(required_cost, protocol.create_burn_bps)?;
    let (actual_burn, _tail_redirect) = compute_asymptotic_tail_burn(
        dclone_mint.supply,
        DCLONE_GENESIS_SUPPLY,
        protocol.dclone_min_supply_floor,
        requested_burn,
    );
    let lock_amount = required_cost
        .checked_sub(actual_burn)
        .ok_or(DeepCloneError::MathOverflow)?;
    if lock_amount == 0 {
        return Err(DeepCloneError::InvalidParameter.into());
    }

    let rent = Rent::get()?;
    let pool_seeds = &[
        CLONE_POOL_SEED,
        protocol_pda.key.as_ref(),
        &clone_id_hash,
        &[pool_bump],
    ];

    // 2. Create ClonePool PDA account
    invoke_signed(
        &system_instruction::create_account(
            creator.key,
            clone_pool_pda.key,
            rent.minimum_balance(ClonePool::SPACE),
            ClonePool::SPACE as u64,
            program_id,
        ),
        &[creator.clone(), clone_pool_pda.clone(), system_program.clone()],
        &[pool_seeds],
    )?;

    // 3. Create & initialize Clone Mint PDA (8 decimals, freeze_authority = None)
    invoke_signed(
        &system_instruction::create_account(
            creator.key,
            clone_mint_pda.key,
            rent.minimum_balance(Mint::LEN),
            Mint::LEN as u64,
            token_program.key,
        ),
        &[creator.clone(), clone_mint_pda.clone(), system_program.clone()],
        &[&[CLONE_MINT_SEED, clone_pool_pda.key.as_ref(), &[mint_bump]]],
    )?;
    invoke(
        &token_ix::initialize_mint2(
            token_program.key,
            clone_mint_pda.key,
            clone_pool_pda.key,
            None, // Freeze authority permanently None
            DCLONE_DECIMALS,
        )?,
        &[clone_mint_pda.clone(), token_program.clone()],
    )?;

    // 4. Create pool vaults
    create_pda_token_account_v3(
        creator,
        clone_dclone_vault_pda,
        dclone_mint_acc,
        clone_pool_pda.key,
        token_program,
        system_program,
        &[
            CLONE_DCLONE_VAULT_SEED,
            clone_pool_pda.key.as_ref(),
            &[dclone_vault_bump],
        ],
    )?;
    create_pda_token_account_v3(
        creator,
        clone_token_vault_pda,
        clone_mint_pda,
        clone_pool_pda.key,
        token_program,
        system_program,
        &[
            CLONE_TOKEN_VAULT_SEED,
            clone_pool_pda.key.as_ref(),
            &[token_vault_bump],
        ],
    )?;
    create_pda_token_account_v3(
        creator,
        creator_fee_vault_pda,
        dclone_mint_acc,
        clone_pool_pda.key,
        token_program,
        system_program,
        &[
            CLONE_FEE_VAULT_SEED,
            clone_pool_pda.key.as_ref(),
            &[fee_vault_bump],
        ],
    )?;

    // 5. Lock `$DCLONE` permanently into pool & execute floor-guarded creation burn
    invoke(
        &token_ix::transfer(
            token_program.key,
            creator_dclone_ata.key,
            clone_dclone_vault_pda.key,
            creator.key,
            &[],
            lock_amount,
        )?,
        &[
            creator_dclone_ata.clone(),
            clone_dclone_vault_pda.clone(),
            creator.clone(),
            token_program.clone(),
        ],
    )?;
    if actual_burn > 0 {
        invoke(
            &token_ix::burn(
                token_program.key,
                creator_dclone_ata.key,
                dclone_mint_acc.key,
                creator.key,
                &[],
                actual_burn,
            )?,
            &[
                creator_dclone_ata.clone(),
                dclone_mint_acc.clone(),
                creator.clone(),
                token_program.clone(),
            ],
        )?;
    }

    // 6. Mint exact hard-capped Clone Token supply into pool vault
    invoke_signed(
        &token_ix::mint_to(
            token_program.key,
            clone_mint_pda.key,
            clone_token_vault_pda.key,
            clone_pool_pda.key,
            &[],
            protocol.clone_token_supply,
        )?,
        &[
            clone_mint_pda.clone(),
            clone_token_vault_pda.clone(),
            clone_pool_pda.clone(),
            token_program.clone(),
        ],
        &[pool_seeds],
    )?;

    // 7. PERMANENTLY REVOKE Mint Authority -> None inside the same atomic instruction!
    invoke_signed(
        &token_ix::set_authority(
            token_program.key,
            clone_mint_pda.key,
            None,
            AuthorityType::MintTokens,
            clone_pool_pda.key,
            &[],
        )?,
        &[
            clone_mint_pda.clone(),
            clone_pool_pda.clone(),
            token_program.clone(),
        ],
        &[pool_seeds],
    )?;

    let clone_index = protocol.total_clones;
    protocol.total_clones = protocol
        .total_clones
        .checked_add(1)
        .ok_or(DeepCloneError::MathOverflow)?;
    protocol.total_dclone_locked = protocol
        .total_dclone_locked
        .checked_add(lock_amount)
        .ok_or(DeepCloneError::MathOverflow)?;
    protocol.total_dclone_burned = protocol
        .total_dclone_burned
        .checked_add(actual_burn)
        .ok_or(DeepCloneError::MathOverflow)?;
    protocol.pack(&mut protocol_pda.try_borrow_mut_data()?)?;

    let clone_pool = ClonePool {
        bump: pool_bump,
        protocol: *protocol_pda.key,
        creator: *creator.key,
        clone_id_hash,
        clone_index,
        clone_mint: *clone_mint_pda.key,
        dclone_vault: *clone_dclone_vault_pda.key,
        clone_vault: *clone_token_vault_pda.key,
        creator_fee_vault: *creator_fee_vault_pda.key,
        access_threshold,
        name,
        symbol,
        uri,
        dclone_locked_at_creation: lock_amount,
        dclone_burned_at_creation: actual_burn,
        total_volume_dclone: 0,
        total_usage_calls: 0,
        total_usage_dclone: 0,
        total_clone_burned: 0,
        total_dclone_burned: actual_burn,
        total_creator_fees_earned: 0,
    };
    clone_pool.pack(&mut clone_pool_pda.try_borrow_mut_data()?)?;

    msg!(
        "Clone #{} created: locked={} $DCLONE, burned={} $DCLONE, clone_mint authority REVOKED",
        clone_index,
        lock_amount,
        actual_burn
    );
    Ok(())
}

fn process_buy_clone_token(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    amount_in_dclone: u64,
    min_out_clone: u64,
) -> ProgramResult {
    let acc = &mut accounts.iter();
    let buyer = next_account_info(acc)?;
    let protocol_pda = next_account_info(acc)?;
    let clone_pool_pda = next_account_info(acc)?;
    let dclone_mint_acc = next_account_info(acc)?;
    let clone_dclone_vault_pda = next_account_info(acc)?;
    let clone_token_vault_pda = next_account_info(acc)?;
    let creator_fee_vault_pda = next_account_info(acc)?;
    let buyer_dclone_ata = next_account_info(acc)?;
    let buyer_clone_ata = next_account_info(acc)?;
    let token_program = next_account_info(acc)?;

    if !buyer.is_signer {
        return Err(DeepCloneError::Unauthorized.into());
    }
    assert_token_program(token_program)?;
    if amount_in_dclone == 0 {
        return Err(DeepCloneError::ZeroAmount.into());
    }
    if protocol_pda.owner != program_id || clone_pool_pda.owner != program_id {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let mut protocol = ProtocolState::unpack(&protocol_pda.try_borrow_data()?)?;
    let mut pool = ClonePool::unpack(&clone_pool_pda.try_borrow_data()?)?;
    if &pool.protocol != protocol_pda.key
        || &protocol.dclone_mint != dclone_mint_acc.key
        || &pool.dclone_vault != clone_dclone_vault_pda.key
        || &pool.clone_vault != clone_token_vault_pda.key
        || &pool.creator_fee_vault != creator_fee_vault_pda.key
    {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let dclone_mint = unpack_mint(dclone_mint_acc)?;
    let dclone_vault = unpack_token_account(
        clone_dclone_vault_pda,
        dclone_mint_acc.key,
        Some(clone_pool_pda.key),
    )?;
    let clone_vault = unpack_token_account(
        clone_token_vault_pda,
        &pool.clone_mint,
        Some(clone_pool_pda.key),
    )?;
    let _ = unpack_token_account(buyer_dclone_ata, dclone_mint_acc.key, Some(buyer.key))?;
    let _ = unpack_token_account(buyer_clone_ata, &pool.clone_mint, Some(buyer.key))?;

    let fee_dclone = split_bps(amount_in_dclone, protocol.trade_fee_bps)?;
    let net_in_dclone = amount_in_dclone
        .checked_sub(fee_dclone)
        .ok_or(DeepCloneError::MathOverflow)?;
    let creator_base = fee_dclone / 2;
    let burn_req = fee_dclone
        .checked_sub(creator_base)
        .ok_or(DeepCloneError::MathOverflow)?;
    let (actual_burn, overflow) = compute_asymptotic_tail_burn(
        dclone_mint.supply,
        DCLONE_GENESIS_SUPPLY,
        protocol.dclone_min_supply_floor,
        burn_req,
    );
    let creator_fee = creator_base
        .checked_add(overflow)
        .ok_or(DeepCloneError::MathOverflow)?;

    let clone_out = constant_product_out(net_in_dclone, dclone_vault.amount, clone_vault.amount)?;
    if clone_out < min_out_clone {
        return Err(DeepCloneError::SlippageExceeded.into());
    }

    // 1. Net $DCLONE into pool
    invoke(
        &token_ix::transfer(
            token_program.key,
            buyer_dclone_ata.key,
            clone_dclone_vault_pda.key,
            buyer.key,
            &[],
            net_in_dclone,
        )?,
        &[
            buyer_dclone_ata.clone(),
            clone_dclone_vault_pda.clone(),
            buyer.clone(),
            token_program.clone(),
        ],
    )?;

    // 2. Creator fee
    if creator_fee > 0 {
        invoke(
            &token_ix::transfer(
                token_program.key,
                buyer_dclone_ata.key,
                creator_fee_vault_pda.key,
                buyer.key,
                &[],
                creator_fee,
            )?,
            &[
                buyer_dclone_ata.clone(),
                creator_fee_vault_pda.clone(),
                buyer.clone(),
                token_program.clone(),
            ],
        )?;
    }

    // 3. Floor-guarded $DCLONE burn
    if actual_burn > 0 {
        invoke(
            &token_ix::burn(
                token_program.key,
                buyer_dclone_ata.key,
                dclone_mint_acc.key,
                buyer.key,
                &[],
                actual_burn,
            )?,
            &[
                buyer_dclone_ata.clone(),
                dclone_mint_acc.clone(),
                buyer.clone(),
                token_program.clone(),
            ],
        )?;
    }

    // 4. Clone tokens out to buyer
    let pool_seeds = &[
        CLONE_POOL_SEED,
        protocol_pda.key.as_ref(),
        &pool.clone_id_hash,
        &[pool.bump],
    ];
    invoke_signed(
        &token_ix::transfer(
            token_program.key,
            clone_token_vault_pda.key,
            buyer_clone_ata.key,
            clone_pool_pda.key,
            &[],
            clone_out,
        )?,
        &[
            clone_token_vault_pda.clone(),
            buyer_clone_ata.clone(),
            clone_pool_pda.clone(),
            token_program.clone(),
        ],
        &[pool_seeds],
    )?;

    protocol.total_dclone_burned = protocol
        .total_dclone_burned
        .checked_add(actual_burn)
        .ok_or(DeepCloneError::MathOverflow)?;
    protocol.pack(&mut protocol_pda.try_borrow_mut_data()?)?;

    pool.total_volume_dclone = pool
        .total_volume_dclone
        .checked_add(amount_in_dclone)
        .ok_or(DeepCloneError::MathOverflow)?;
    pool.total_dclone_burned = pool
        .total_dclone_burned
        .checked_add(actual_burn)
        .ok_or(DeepCloneError::MathOverflow)?;
    pool.total_creator_fees_earned = pool
        .total_creator_fees_earned
        .checked_add(creator_fee)
        .ok_or(DeepCloneError::MathOverflow)?;
    pool.pack(&mut clone_pool_pda.try_borrow_mut_data()?)?;

    msg!(
        "Bought clone={} for dclone={} (burn={}, creator_fee={})",
        clone_out,
        amount_in_dclone,
        actual_burn,
        creator_fee
    );
    Ok(())
}

fn process_sell_clone_token(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    amount_in_clone: u64,
    min_out_dclone: u64,
) -> ProgramResult {
    let acc = &mut accounts.iter();
    let seller = next_account_info(acc)?;
    let protocol_pda = next_account_info(acc)?;
    let clone_pool_pda = next_account_info(acc)?;
    let dclone_mint_acc = next_account_info(acc)?;
    let clone_dclone_vault_pda = next_account_info(acc)?;
    let clone_token_vault_pda = next_account_info(acc)?;
    let creator_fee_vault_pda = next_account_info(acc)?;
    let seller_clone_ata = next_account_info(acc)?;
    let seller_dclone_ata = next_account_info(acc)?;
    let token_program = next_account_info(acc)?;

    if !seller.is_signer {
        return Err(DeepCloneError::Unauthorized.into());
    }
    assert_token_program(token_program)?;
    if amount_in_clone == 0 {
        return Err(DeepCloneError::ZeroAmount.into());
    }
    if protocol_pda.owner != program_id || clone_pool_pda.owner != program_id {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let mut protocol = ProtocolState::unpack(&protocol_pda.try_borrow_data()?)?;
    let mut pool = ClonePool::unpack(&clone_pool_pda.try_borrow_data()?)?;
    if &pool.protocol != protocol_pda.key
        || &protocol.dclone_mint != dclone_mint_acc.key
        || &pool.dclone_vault != clone_dclone_vault_pda.key
        || &pool.clone_vault != clone_token_vault_pda.key
        || &pool.creator_fee_vault != creator_fee_vault_pda.key
    {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let dclone_mint = unpack_mint(dclone_mint_acc)?;
    let dclone_vault = unpack_token_account(
        clone_dclone_vault_pda,
        dclone_mint_acc.key,
        Some(clone_pool_pda.key),
    )?;
    let clone_vault = unpack_token_account(
        clone_token_vault_pda,
        &pool.clone_mint,
        Some(clone_pool_pda.key),
    )?;
    let _ = unpack_token_account(seller_clone_ata, &pool.clone_mint, Some(seller.key))?;
    let _ = unpack_token_account(seller_dclone_ata, dclone_mint_acc.key, Some(seller.key))?;

    let gross_dclone_out =
        constant_product_out(amount_in_clone, clone_vault.amount, dclone_vault.amount)?;
    let fee_dclone = split_bps(gross_dclone_out, protocol.trade_fee_bps)?;
    let net_dclone_out = gross_dclone_out
        .checked_sub(fee_dclone)
        .ok_or(DeepCloneError::MathOverflow)?;
    if net_dclone_out < min_out_dclone {
        return Err(DeepCloneError::SlippageExceeded.into());
    }

    let creator_base = fee_dclone / 2;
    let burn_req = fee_dclone
        .checked_sub(creator_base)
        .ok_or(DeepCloneError::MathOverflow)?;
    let (actual_burn, overflow) = compute_asymptotic_tail_burn(
        dclone_mint.supply,
        DCLONE_GENESIS_SUPPLY,
        protocol.dclone_min_supply_floor,
        burn_req,
    );
    let creator_fee = creator_base
        .checked_add(overflow)
        .ok_or(DeepCloneError::MathOverflow)?;

    // 1. Clone tokens into pool
    invoke(
        &token_ix::transfer(
            token_program.key,
            seller_clone_ata.key,
            clone_token_vault_pda.key,
            seller.key,
            &[],
            amount_in_clone,
        )?,
        &[
            seller_clone_ata.clone(),
            clone_token_vault_pda.clone(),
            seller.clone(),
            token_program.clone(),
        ],
    )?;

    let pool_seeds = &[
        CLONE_POOL_SEED,
        protocol_pda.key.as_ref(),
        &pool.clone_id_hash,
        &[pool.bump],
    ];

    // 2. Net $DCLONE to seller
    invoke_signed(
        &token_ix::transfer(
            token_program.key,
            clone_dclone_vault_pda.key,
            seller_dclone_ata.key,
            clone_pool_pda.key,
            &[],
            net_dclone_out,
        )?,
        &[
            clone_dclone_vault_pda.clone(),
            seller_dclone_ata.clone(),
            clone_pool_pda.clone(),
            token_program.clone(),
        ],
        &[pool_seeds],
    )?;

    // 3. Creator fee
    if creator_fee > 0 {
        invoke_signed(
            &token_ix::transfer(
                token_program.key,
                clone_dclone_vault_pda.key,
                creator_fee_vault_pda.key,
                clone_pool_pda.key,
                &[],
                creator_fee,
            )?,
            &[
                clone_dclone_vault_pda.clone(),
                creator_fee_vault_pda.clone(),
                clone_pool_pda.clone(),
                token_program.clone(),
            ],
            &[pool_seeds],
        )?;
    }

    // 4. Floor-guarded $DCLONE burn directly from vault
    if actual_burn > 0 {
        invoke_signed(
            &token_ix::burn(
                token_program.key,
                clone_dclone_vault_pda.key,
                dclone_mint_acc.key,
                clone_pool_pda.key,
                &[],
                actual_burn,
            )?,
            &[
                clone_dclone_vault_pda.clone(),
                dclone_mint_acc.clone(),
                clone_pool_pda.clone(),
                token_program.clone(),
            ],
            &[pool_seeds],
        )?;
    }

    protocol.total_dclone_burned = protocol
        .total_dclone_burned
        .checked_add(actual_burn)
        .ok_or(DeepCloneError::MathOverflow)?;
    protocol.pack(&mut protocol_pda.try_borrow_mut_data()?)?;

    pool.total_volume_dclone = pool
        .total_volume_dclone
        .checked_add(gross_dclone_out)
        .ok_or(DeepCloneError::MathOverflow)?;
    pool.total_dclone_burned = pool
        .total_dclone_burned
        .checked_add(actual_burn)
        .ok_or(DeepCloneError::MathOverflow)?;
    pool.total_creator_fees_earned = pool
        .total_creator_fees_earned
        .checked_add(creator_fee)
        .ok_or(DeepCloneError::MathOverflow)?;
    pool.pack(&mut clone_pool_pda.try_borrow_mut_data()?)?;

    msg!(
        "Sold clone={} for net_dclone={} (burn={}, creator_fee={})",
        amount_in_clone,
        net_dclone_out,
        actual_burn,
        creator_fee
    );
    Ok(())
}

fn process_pay_for_usage(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    amount_dclone: u64,
) -> ProgramResult {
    let acc = &mut accounts.iter();
    let payer = next_account_info(acc)?;
    let protocol_pda = next_account_info(acc)?;
    let clone_pool_pda = next_account_info(acc)?;
    let dclone_mint_acc = next_account_info(acc)?;
    let clone_mint_acc = next_account_info(acc)?;
    let clone_dclone_vault_pda = next_account_info(acc)?;
    let clone_token_vault_pda = next_account_info(acc)?;
    let creator_fee_vault_pda = next_account_info(acc)?;
    let payer_dclone_ata = next_account_info(acc)?;
    let token_program = next_account_info(acc)?;

    if !payer.is_signer {
        return Err(DeepCloneError::Unauthorized.into());
    }
    assert_token_program(token_program)?;
    if amount_dclone == 0 {
        return Err(DeepCloneError::ZeroAmount.into());
    }
    if protocol_pda.owner != program_id || clone_pool_pda.owner != program_id {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let mut protocol = ProtocolState::unpack(&protocol_pda.try_borrow_data()?)?;
    let mut pool = ClonePool::unpack(&clone_pool_pda.try_borrow_data()?)?;
    if &pool.protocol != protocol_pda.key
        || &protocol.dclone_mint != dclone_mint_acc.key
        || &pool.clone_mint != clone_mint_acc.key
        || &pool.dclone_vault != clone_dclone_vault_pda.key
        || &pool.clone_vault != clone_token_vault_pda.key
        || &pool.creator_fee_vault != creator_fee_vault_pda.key
    {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let dclone_mint = unpack_mint(dclone_mint_acc)?;
    let clone_mint = unpack_mint(clone_mint_acc)?;
    let dclone_vault = unpack_token_account(
        clone_dclone_vault_pda,
        dclone_mint_acc.key,
        Some(clone_pool_pda.key),
    )?;
    let clone_vault = unpack_token_account(
        clone_token_vault_pda,
        clone_mint_acc.key,
        Some(clone_pool_pda.key),
    )?;
    let _ = unpack_token_account(payer_dclone_ata, dclone_mint_acc.key, Some(payer.key))?;

    // 70% creator, 20% Clone buyback & burn, 10% $DCLONE burn
    let dclone_burn_req = split_bps(amount_dclone, protocol.usage_dclone_burn_bps)?;
    let clone_buyback_req = split_bps(amount_dclone, protocol.usage_clone_burn_bps)?;
    let creator_base = amount_dclone
        .checked_sub(dclone_burn_req)
        .and_then(|v| v.checked_sub(clone_buyback_req))
        .ok_or(DeepCloneError::MathOverflow)?;

    // Satoshi Asymptotic Tail-guarded $DCLONE burn (100x+ brake inside final 10%, redirecting 99%+ to relay/creator loop)
    let (actual_dclone_burn, dclone_overflow) = compute_asymptotic_tail_burn(
        dclone_mint.supply,
        DCLONE_GENESIS_SUPPLY,
        protocol.dclone_min_supply_floor,
        dclone_burn_req,
    );
    let mut creator_total = creator_base
        .checked_add(dclone_overflow)
        .ok_or(DeepCloneError::MathOverflow)?;

    // Floor-guarded Clone Token buyback & burn
    let mut actual_clone_burn: u64 = 0;
    let clone_burnable = clone_mint
        .supply
        .saturating_sub(protocol.clone_min_supply_floor);

    if clone_burnable > 0 && clone_buyback_req > 0 {
        if let Ok(bought_clone) =
            constant_product_out(clone_buyback_req, dclone_vault.amount, clone_vault.amount)
        {
            let burn_qty = bought_clone.min(clone_burnable);
            if burn_qty > 0 {
                // Inject buyback $DCLONE into pool vault & burn bought Clone Tokens from pool vault
                invoke(
                    &token_ix::transfer(
                        token_program.key,
                        payer_dclone_ata.key,
                        clone_dclone_vault_pda.key,
                        payer.key,
                        &[],
                        clone_buyback_req,
                    )?,
                    &[
                        payer_dclone_ata.clone(),
                        clone_dclone_vault_pda.clone(),
                        payer.clone(),
                        token_program.clone(),
                    ],
                )?;

                let pool_seeds = &[
                    CLONE_POOL_SEED,
                    protocol_pda.key.as_ref(),
                    &pool.clone_id_hash,
                    &[pool.bump],
                ];
                invoke_signed(
                    &token_ix::burn(
                        token_program.key,
                        clone_token_vault_pda.key,
                        clone_mint_acc.key,
                        clone_pool_pda.key,
                        &[],
                        burn_qty,
                    )?,
                    &[
                        clone_token_vault_pda.clone(),
                        clone_mint_acc.clone(),
                        clone_pool_pda.clone(),
                        token_program.clone(),
                    ],
                    &[pool_seeds],
                )?;
                actual_clone_burn = burn_qty;
            } else {
                creator_total = creator_total
                    .checked_add(clone_buyback_req)
                    .ok_or(DeepCloneError::MathOverflow)?;
            }
        } else {
            creator_total = creator_total
                .checked_add(clone_buyback_req)
                .ok_or(DeepCloneError::MathOverflow)?;
        }
    } else {
        // Clone token already reached hard floor — redirect buyback budget to creator revenue
        creator_total = creator_total
            .checked_add(clone_buyback_req)
            .ok_or(DeepCloneError::MathOverflow)?;
    }

    // Transfer creator revenue
    if creator_total > 0 {
        invoke(
            &token_ix::transfer(
                token_program.key,
                payer_dclone_ata.key,
                creator_fee_vault_pda.key,
                payer.key,
                &[],
                creator_total,
            )?,
            &[
                payer_dclone_ata.clone(),
                creator_fee_vault_pda.clone(),
                payer.clone(),
                token_program.clone(),
            ],
        )?;
    }

    // Burn $DCLONE directly from payer
    if actual_dclone_burn > 0 {
        invoke(
            &token_ix::burn(
                token_program.key,
                payer_dclone_ata.key,
                dclone_mint_acc.key,
                payer.key,
                &[],
                actual_dclone_burn,
            )?,
            &[
                payer_dclone_ata.clone(),
                dclone_mint_acc.clone(),
                payer.clone(),
                token_program.clone(),
            ],
        )?;
    }

    protocol.total_dclone_burned = protocol
        .total_dclone_burned
        .checked_add(actual_dclone_burn)
        .ok_or(DeepCloneError::MathOverflow)?;
    protocol.total_usage_calls = protocol
        .total_usage_calls
        .checked_add(1)
        .ok_or(DeepCloneError::MathOverflow)?;
    protocol.pack(&mut protocol_pda.try_borrow_mut_data()?)?;

    pool.total_usage_calls = pool
        .total_usage_calls
        .checked_add(1)
        .ok_or(DeepCloneError::MathOverflow)?;
    pool.total_usage_dclone = pool
        .total_usage_dclone
        .checked_add(amount_dclone)
        .ok_or(DeepCloneError::MathOverflow)?;
    pool.total_clone_burned = pool
        .total_clone_burned
        .checked_add(actual_clone_burn)
        .ok_or(DeepCloneError::MathOverflow)?;
    pool.total_dclone_burned = pool
        .total_dclone_burned
        .checked_add(actual_dclone_burn)
        .ok_or(DeepCloneError::MathOverflow)?;
    pool.total_creator_fees_earned = pool
        .total_creator_fees_earned
        .checked_add(creator_total)
        .ok_or(DeepCloneError::MathOverflow)?;
    pool.pack(&mut clone_pool_pda.try_borrow_mut_data()?)?;

    msg!(
        "AI Usage paid={} $DCLONE: creator={}, dclone_burned={}, clone_burned={}",
        amount_dclone,
        creator_total,
        actual_dclone_burn,
        actual_clone_burn
    );
    Ok(())
}

fn process_claim_creator_fees(program_id: &Pubkey, accounts: &[AccountInfo]) -> ProgramResult {
    let acc = &mut accounts.iter();
    let creator = next_account_info(acc)?;
    let clone_pool_pda = next_account_info(acc)?;
    let creator_fee_vault_pda = next_account_info(acc)?;
    let creator_dclone_ata = next_account_info(acc)?;
    let token_program = next_account_info(acc)?;

    if !creator.is_signer {
        return Err(DeepCloneError::Unauthorized.into());
    }
    assert_token_program(token_program)?;
    if clone_pool_pda.owner != program_id {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let pool = ClonePool::unpack(&clone_pool_pda.try_borrow_data()?)?;
    if &pool.creator != creator.key || &pool.creator_fee_vault != creator_fee_vault_pda.key {
        return Err(DeepCloneError::Unauthorized.into());
    }

    let fee_vault = TokenAccount::unpack(&creator_fee_vault_pda.try_borrow_data()?)
        .map_err(|_| DeepCloneError::InvalidTokenAccount)?;
    if fee_vault.owner != *clone_pool_pda.key {
        return Err(DeepCloneError::InvalidTokenAccount.into());
    }
    let _ = unpack_token_account(creator_dclone_ata, &fee_vault.mint, Some(creator.key))?;
    if fee_vault.amount == 0 {
        return Err(DeepCloneError::NoFeesToClaim.into());
    }

    let pool_seeds = &[
        CLONE_POOL_SEED,
        pool.protocol.as_ref(),
        &pool.clone_id_hash,
        &[pool.bump],
    ];
    invoke_signed(
        &token_ix::transfer(
            token_program.key,
            creator_fee_vault_pda.key,
            creator_dclone_ata.key,
            clone_pool_pda.key,
            &[],
            fee_vault.amount,
        )?,
        &[
            creator_fee_vault_pda.clone(),
            creator_dclone_ata.clone(),
            clone_pool_pda.clone(),
            token_program.clone(),
        ],
        &[pool_seeds],
    )?;

    msg!("Creator claimed {} $DCLONE in fees", fee_vault.amount);
    Ok(())
}

fn process_initialize_halving_vault(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    vault_id_hash: [u8; 32],
    total_locked: u64,
    epoch_duration_secs: u64,
) -> ProgramResult {
    let acc = &mut accounts.iter();
    let funder = next_account_info(acc)?;
    let protocol_pda = next_account_info(acc)?;
    let dclone_mint_acc = next_account_info(acc)?;
    let beneficiary = next_account_info(acc)?;
    let halving_vault_pda = next_account_info(acc)?;
    let halving_token_vault_pda = next_account_info(acc)?;
    let funder_dclone_ata = next_account_info(acc)?;
    let token_program = next_account_info(acc)?;
    let system_program = next_account_info(acc)?;

    if !funder.is_signer {
        return Err(DeepCloneError::Unauthorized.into());
    }
    assert_token_program(token_program)?;
    if total_locked == 0 || epoch_duration_secs == 0 {
        return Err(DeepCloneError::InvalidParameter.into());
    }
    if protocol_pda.owner != program_id {
        return Err(DeepCloneError::InvalidPda.into());
    }
    let protocol = ProtocolState::unpack(&protocol_pda.try_borrow_data()?)?;
    if &protocol.dclone_mint != dclone_mint_acc.key {
        return Err(DeepCloneError::InvalidTokenAccount.into());
    }
    let _ = unpack_token_account(funder_dclone_ata, dclone_mint_acc.key, Some(funder.key))?;

    let (expected_vault, vault_bump) = Pubkey::find_program_address(
        &[HALVING_VAULT_SEED, protocol_pda.key.as_ref(), &vault_id_hash],
        program_id,
    );
    let (expected_token_vault, token_vault_bump) = Pubkey::find_program_address(
        &[HALVING_TOKEN_VAULT_SEED, halving_vault_pda.key.as_ref()],
        program_id,
    );
    if halving_vault_pda.key != &expected_vault
        || halving_token_vault_pda.key != &expected_token_vault
    {
        return Err(DeepCloneError::InvalidPda.into());
    }
    if !halving_vault_pda.data_is_empty() {
        return Err(DeepCloneError::AlreadyInitialized.into());
    }

    let rent = Rent::get()?;
    invoke_signed(
        &system_instruction::create_account(
            funder.key,
            halving_vault_pda.key,
            rent.minimum_balance(HalvingVault::SPACE),
            HalvingVault::SPACE as u64,
            program_id,
        ),
        &[funder.clone(), halving_vault_pda.clone(), system_program.clone()],
        &[&[
            HALVING_VAULT_SEED,
            protocol_pda.key.as_ref(),
            &vault_id_hash,
            &[vault_bump],
        ]],
    )?;

    create_pda_token_account_v3(
        funder,
        halving_token_vault_pda,
        dclone_mint_acc,
        halving_vault_pda.key,
        token_program,
        system_program,
        &[
            HALVING_TOKEN_VAULT_SEED,
            halving_vault_pda.key.as_ref(),
            &[token_vault_bump],
        ],
    )?;

    invoke(
        &token_ix::transfer(
            token_program.key,
            funder_dclone_ata.key,
            halving_token_vault_pda.key,
            funder.key,
            &[],
            total_locked,
        )?,
        &[
            funder_dclone_ata.clone(),
            halving_token_vault_pda.clone(),
            funder.clone(),
            token_program.clone(),
        ],
    )?;

    let clock = Clock::get()?;
    let vault = HalvingVault {
        bump: vault_bump,
        protocol: *protocol_pda.key,
        beneficiary: *beneficiary.key,
        vault_id_hash,
        token_vault: *halving_token_vault_pda.key,
        total_locked,
        total_released: 0,
        start_timestamp: clock.unix_timestamp,
        epoch_duration_secs,
    };
    vault.pack(&mut halving_vault_pda.try_borrow_mut_data()?)?;
    msg!(
        "BTC HalvingVault locked {} $DCLONE (epoch={}s, beneficiary={})",
        total_locked,
        epoch_duration_secs,
        beneficiary.key
    );
    Ok(())
}

fn process_claim_halving_release(program_id: &Pubkey, accounts: &[AccountInfo]) -> ProgramResult {
    let acc = &mut accounts.iter();
    let beneficiary = next_account_info(acc)?;
    let halving_vault_pda = next_account_info(acc)?;
    let halving_token_vault_pda = next_account_info(acc)?;
    let beneficiary_dclone_ata = next_account_info(acc)?;
    let token_program = next_account_info(acc)?;

    if !beneficiary.is_signer {
        return Err(DeepCloneError::Unauthorized.into());
    }
    assert_token_program(token_program)?;
    if halving_vault_pda.owner != program_id {
        return Err(DeepCloneError::InvalidPda.into());
    }

    let mut vault = HalvingVault::unpack(&halving_vault_pda.try_borrow_data()?)?;
    if &vault.beneficiary != beneficiary.key || &vault.token_vault != halving_token_vault_pda.key {
        return Err(DeepCloneError::Unauthorized.into());
    }

    let token_vault = TokenAccount::unpack(&halving_token_vault_pda.try_borrow_data()?)
        .map_err(|_| DeepCloneError::InvalidTokenAccount)?;
    if token_vault.owner != *halving_vault_pda.key {
        return Err(DeepCloneError::InvalidTokenAccount.into());
    }
    let _ = unpack_token_account(beneficiary_dclone_ata, &token_vault.mint, Some(beneficiary.key))?;

    let now = Clock::get()?.unix_timestamp;
    let elapsed = if now > vault.start_timestamp {
        (now - vault.start_timestamp) as u64
    } else {
        0
    };
    let vested = compute_halving_vested(vault.total_locked, elapsed, vault.epoch_duration_secs)?;
    let claimable = vested
        .saturating_sub(vault.total_released)
        .min(token_vault.amount);
    if claimable == 0 {
        return Err(DeepCloneError::NothingToRelease.into());
    }

    let vault_seeds = &[
        HALVING_VAULT_SEED,
        vault.protocol.as_ref(),
        &vault.vault_id_hash,
        &[vault.bump],
    ];
    invoke_signed(
        &token_ix::transfer(
            token_program.key,
            halving_token_vault_pda.key,
            beneficiary_dclone_ata.key,
            halving_vault_pda.key,
            &[],
            claimable,
        )?,
        &[
            halving_token_vault_pda.clone(),
            beneficiary_dclone_ata.clone(),
            halving_vault_pda.clone(),
            token_program.clone(),
        ],
        &[vault_seeds],
    )?;

    vault.total_released = vault
        .total_released
        .checked_add(claimable)
        .ok_or(DeepCloneError::MathOverflow)?;
    vault.pack(&mut halving_vault_pda.try_borrow_mut_data()?)?;
    msg!(
        "BTC HalvingVault released {} $DCLONE (total_released={}/{})",
        claimable,
        vault.total_released,
        vault.total_locked
    );
    Ok(())
}

fn process_transfer_halving_beneficiary(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
) -> ProgramResult {
    let acc = &mut accounts.iter();
    let current_beneficiary = next_account_info(acc)?;
    let halving_vault_pda = next_account_info(acc)?;
    let new_beneficiary = next_account_info(acc)?;

    if !current_beneficiary.is_signer {
        return Err(DeepCloneError::Unauthorized.into());
    }
    if halving_vault_pda.owner != program_id {
        return Err(DeepCloneError::InvalidPda.into());
    }
    let mut vault = HalvingVault::unpack(&halving_vault_pda.try_borrow_data()?)?;
    if &vault.beneficiary != current_beneficiary.key {
        return Err(DeepCloneError::Unauthorized.into());
    }
    vault.beneficiary = *new_beneficiary.key;
    vault.pack(&mut halving_vault_pda.try_borrow_mut_data()?)?;
    msg!(
        "BTC HalvingVault beneficiary transferred to {}",
        new_beneficiary.key
    );
    Ok(())
}
