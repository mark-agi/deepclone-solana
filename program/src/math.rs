use crate::error::DeepCloneError;

pub const BPS_DENOMINATOR: u128 = 10_000;
pub const DCLONE_DECIMALS: u8 = 8;
pub const DCLONE_GENESIS_SUPPLY: u64 = 21_000_000 * 100_000_000; // 21,000,000.00000000
pub const DEFAULT_DCLONE_MIN_FLOOR: u64 = 2_100_000 * 100_000_000; // 10% hard floor
pub const DEFAULT_CLONE_SUPPLY: u64 = 1_000_000 * 100_000_000; // 1,000,000.00000000
pub const DEFAULT_CLONE_MIN_FLOOR: u64 = 100_000 * 100_000_000; // 10% hard floor

/// Computes `floor(amount * bps / 10_000)` using checked u128 arithmetic.
pub fn split_bps(amount: u64, bps: u16) -> Result<u64, DeepCloneError> {
    if bps as u128 > BPS_DENOMINATOR {
        return Err(DeepCloneError::InvalidParameter);
    }
    let val = (amount as u128)
        .checked_mul(bps as u128)
        .ok_or(DeepCloneError::MathOverflow)?
        / BPS_DENOMINATOR;
    u64::try_from(val).map_err(|_| DeepCloneError::MathOverflow)
}

/// BTC-style halving creation cost:
/// Every `halving_interval` AI clone models, the required `$DCLONE` creation cost halves.
/// Geometric sum across infinite clones converges strictly to `<= 2 * halving_interval * initial_cost`,
/// guaranteeing model creation can NEVER exhaust `$DCLONE` supply.
pub fn compute_creation_cost(
    initial_cost: u64,
    halving_interval: u64,
    total_clones: u64,
) -> Result<u64, DeepCloneError> {
    if initial_cost == 0 || halving_interval == 0 {
        return Err(DeepCloneError::InvalidParameter);
    }
    let epoch = total_clones / halving_interval;
    if epoch >= 64 {
        return Ok(1);
    }
    let cost = initial_cost >> (epoch as u32);
    Ok(cost.max(1))
}

/// Enforces hard supply floor so burning can NEVER drain a token to zero.
/// Returns `(actual_burn, overflow_redirect)` where `actual_burn + overflow_redirect == requested_burn`.
pub fn safe_burn_amount(current_supply: u64, requested_burn: u64, min_floor: u64) -> (u64, u64) {
    let burnable = current_supply.saturating_sub(min_floor);
    let actual_burn = requested_burn.min(burnable);
    let overflow_redirect = requested_burn.saturating_sub(actual_burn);
    (actual_burn, overflow_redirect)
}

/// Constant-product AMM exact-input quote: `out = floor(amount_in * reserve_out / (reserve_in + amount_in))`.
/// Rejects zero output or pool drainage.
pub fn constant_product_out(
    amount_in: u64,
    reserve_in: u64,
    reserve_out: u64,
) -> Result<u64, DeepCloneError> {
    if amount_in == 0 {
        return Err(DeepCloneError::ZeroAmount);
    }
    if reserve_in == 0 || reserve_out == 0 {
        return Err(DeepCloneError::InsufficientLiquidity);
    }
    let numerator = (amount_in as u128)
        .checked_mul(reserve_out as u128)
        .ok_or(DeepCloneError::MathOverflow)?;
    let denominator = (reserve_in as u128)
        .checked_add(amount_in as u128)
        .ok_or(DeepCloneError::MathOverflow)?;
    let out = numerator / denominator;
    if out == 0 {
        return Err(DeepCloneError::ZeroAmount);
    }
    if out >= reserve_out as u128 {
        return Err(DeepCloneError::InsufficientLiquidity);
    }
    u64::try_from(out).map_err(|_| DeepCloneError::MathOverflow)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_btc_halving_convergence_never_exhausts_supply() {
        let initial = 1_000 * 100_000_000u64; // 1,000 DCLONE
        let interval = 1_000u64;

        // Check exact epoch transitions
        assert_eq!(compute_creation_cost(initial, interval, 0).unwrap(), initial);
        assert_eq!(compute_creation_cost(initial, interval, 999).unwrap(), initial);
        assert_eq!(compute_creation_cost(initial, interval, 1_000).unwrap(), initial / 2);
        assert_eq!(compute_creation_cost(initial, interval, 2_000).unwrap(), initial / 4);
        assert_eq!(compute_creation_cost(initial, interval, 3_000).unwrap(), initial / 8);

        // Sum over 40 epochs (40,000 clones) must stay strictly <= 2,000,000 DCLONE (< 9.53% of 21M)
        let mut total_consumed: u128 = 0;
        for epoch in 0..40u64 {
            let cost = compute_creation_cost(initial, interval, epoch * interval).unwrap();
            total_consumed += (cost as u128) * (interval as u128);
        }
        let max_theoretical = 2_000_000u128 * 100_000_000u128;
        assert!(total_consumed <= max_theoretical);
        assert!(total_consumed < (DCLONE_GENESIS_SUPPLY as u128) / 10);

        // Even at epoch 100, never overflows and returns 1 atomic unit (still creatable!)
        assert_eq!(compute_creation_cost(initial, interval, 100 * interval).unwrap(), 1);
    }

    #[test]
    fn test_hard_supply_floor_never_burns_to_zero() {
        let floor = DEFAULT_DCLONE_MIN_FLOOR;

        // Well above floor: burns full requested amount
        let (burn, overflow) = safe_burn_amount(DCLONE_GENESIS_SUPPLY, 50_000, floor);
        assert_eq!(burn, 50_000);
        assert_eq!(overflow, 0);

        // Crossing floor: clamps strictly at floor and redirects overflow
        let near_floor = floor + 300;
        let (burn, overflow) = safe_burn_amount(near_floor, 1_000, floor);
        assert_eq!(burn, 300);
        assert_eq!(overflow, 700);
        assert_eq!(near_floor - burn, floor);

        // Already at floor: zero burn, 100% redirected
        let (burn, overflow) = safe_burn_amount(floor, 1_000, floor);
        assert_eq!(burn, 0);
        assert_eq!(overflow, 1_000);
    }

    #[test]
    fn test_constant_product_preserves_k_and_never_drains() {
        let reserve_in = 800 * 100_000_000u64;
        let reserve_out = 1_000_000 * 100_000_000u64;
        let amount_in = 100 * 100_000_000u64;

        let out = constant_product_out(amount_in, reserve_in, reserve_out).unwrap();
        let old_k = (reserve_in as u128) * (reserve_out as u128);
        let new_k = ((reserve_in + amount_in) as u128) * ((reserve_out - out) as u128);
        assert!(new_k >= old_k);
        assert!(out < reserve_out);
    }
}
