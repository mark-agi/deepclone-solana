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

/// v1.3 Satoshi Asymptotic Tail Burn (Final 10% <= 2,100,000 $DCLONE):
/// - Above `tail_threshold` (10% = 2,100,000 $DCLONE): full `requested_burn` applies cleanly.
/// - Once `current_supply <= tail_threshold`: burn rate does NOT dead-stop; instead it enters
///   quadratic-asymptotic exponential slowdown `burn_tail = requested_burn * (S / S_max)^2`:
///     * At 10% (2.1M): 100x slower (1% of base rate), 99%+ circulates to API compute relay & creators
///     * At 5% (1.05M): 400x slower (0.25% of base rate)
///     * At 1% (210k): 10,000x slower (0.01% of base rate)
///     * Approaching 0: mathematically requires infinite AI compute, never exhausting supply.
/// Returns `(actual_burn, relay_circulation_redirect)` in cSat (`1 DCLONE = 100,000,000 cSat`).
pub fn compute_asymptotic_tail_burn(
    current_supply: u64,
    genesis_supply: u64,
    tail_threshold: u64,
    requested_burn: u64,
) -> (u64, u64) {
    const SCALE: u128 = 1_000_000_000;
    const INDESTRUCTIBLE_SEED: u64 = 100_000_000; // 1.00000000 DCLONE eternal seed

    if requested_burn == 0 || genesis_supply == 0 || current_supply <= INDESTRUCTIBLE_SEED {
        return (0, requested_burn);
    }

    if current_supply > tail_threshold {
        // Above 10% transition threshold: burn normally up to threshold, then tail-decay any remainder
        let above = current_supply - tail_threshold;
        if requested_burn <= above {
            return (requested_burn, 0);
        }
        let remainder = requested_burn - above;
        let (tail_part, tail_redirect) = compute_asymptotic_tail_burn(
            tail_threshold,
            genesis_supply,
            tail_threshold,
            remainder,
        );
        return (above + tail_part, tail_redirect);
    }

    // Inside final 10% Satoshi Asymptotic Tail:
    // `burn = requested * 0.01 * (S / tail_threshold)^2`
    // When `tail_threshold = 10% * S_max = 2,100,000`, this equals `requested * (S / S_max)^2` identically!
    if tail_threshold == 0 {
        return (0, requested_burn);
    }
    let ratio_e9 = (current_supply as u128) * SCALE / (tail_threshold as u128);
    let ratio_sq_e9 = (ratio_e9 * ratio_e9) / SCALE;
    // 100x tail brake (`div 100`) at threshold, decaying quadratically toward 0 forever
    let raw_tail = ((requested_burn as u128) * ratio_sq_e9 / (SCALE * 100)) as u64;
    let max_burnable = current_supply.saturating_sub(INDESTRUCTIBLE_SEED);
    let actual_burn = raw_tail.min(requested_burn).min(max_burnable);
    let relay_redirect = requested_burn.saturating_sub(actual_burn);
    (actual_burn, relay_redirect)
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

/// Pure Bitcoin-style geometric halving release curve:
/// - Epoch 0 (`[0, T)`): linearly unlocks `total_locked / 2` (50%)
/// - Epoch 1 (`[T, 2T)`): linearly unlocks `total_locked / 4` (25%)
/// - Epoch k (`[kT, (k+1)T)`): linearly unlocks `total_locked / 2^(k+1)`
/// Never exceeds `total_locked`, and nobody can accelerate unlocks ahead of the clock.
pub fn compute_halving_vested(
    total_locked: u64,
    elapsed_secs: u64,
    epoch_duration_secs: u64,
) -> Result<u64, DeepCloneError> {
    if epoch_duration_secs == 0 {
        return Err(DeepCloneError::InvalidParameter);
    }
    if total_locked == 0 || elapsed_secs == 0 {
        return Ok(0);
    }
    let epoch = elapsed_secs / epoch_duration_secs;
    if epoch >= 63 {
        return Ok(total_locked);
    }
    let in_epoch_secs = elapsed_secs % epoch_duration_secs;

    let mut vested: u128 = 0;
    let mut remaining: u128 = total_locked as u128;

    for _ in 0..epoch {
        let epoch_alloc = remaining / 2;
        vested = vested
            .checked_add(epoch_alloc)
            .ok_or(DeepCloneError::MathOverflow)?;
        remaining = remaining
            .checked_sub(epoch_alloc)
            .ok_or(DeepCloneError::MathOverflow)?;
    }

    // Current epoch linear accrual of `remaining / 2`
    let current_epoch_alloc = remaining / 2;
    let partial = current_epoch_alloc
        .checked_mul(in_epoch_secs as u128)
        .ok_or(DeepCloneError::MathOverflow)?
        / (epoch_duration_secs as u128);

    let total_vested = vested
        .checked_add(partial)
        .ok_or(DeepCloneError::MathOverflow)?
        .min(total_locked as u128);

    u64::try_from(total_vested).map_err(|_| DeepCloneError::MathOverflow)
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

    #[test]
    fn test_btc_halving_vault_vesting_curve() {
        let locked = 10_500_000 * 100_000_000u64; // 10.5M $DCLONE (50% of 21M)
        let epoch = 126_144_000u64; // 4 years in seconds

        // At t=0: 0 released
        assert_eq!(compute_halving_vested(locked, 0, epoch).unwrap(), 0);
        // Halfway through Epoch 0 (Year 2): 25% of vault unlocked
        assert_eq!(compute_halving_vested(locked, epoch / 2, epoch).unwrap(), locked / 4);
        // End of Epoch 0 (Year 4): 50% unlocked
        assert_eq!(compute_halving_vested(locked, epoch, epoch).unwrap(), locked / 2);
        // End of Epoch 1 (Year 8): 75% unlocked (50% + 25%)
        assert_eq!(compute_halving_vested(locked, epoch * 2, epoch).unwrap(), (locked * 3) / 4);
        // End of Epoch 2 (Year 12): 87.5% unlocked
        assert_eq!(compute_halving_vested(locked, epoch * 3, epoch).unwrap(), (locked * 7) / 8);
        // Always strictly <= total_locked
        assert_eq!(compute_halving_vested(locked, epoch * 70, epoch).unwrap(), locked);
    }

    #[test]
    fn test_satoshi_asymptotic_tail_burn_never_stalls_or_exhausts() {
        let max_s = DCLONE_GENESIS_SUPPLY; // 21,000,000 DCLONE
        let tail_10pct = DEFAULT_DCLONE_MIN_FLOOR; // 2,100,000 DCLONE
        let req = 1_000_000u64; // 0.01 DCLONE = 1,000,000 cSat

        // Above 10%: full burn executes
        let (b0, r0) = compute_asymptotic_tail_burn(max_s, max_s, tail_10pct, req);
        assert_eq!((b0, r0), (req, 0));

        // Exactly at 10% (2.1M): drops 100x to 1% (10,000 cSat), 99% circulates to compute relay
        let (b10, r10) = compute_asymptotic_tail_burn(tail_10pct, max_s, tail_10pct, req);
        assert_eq!(b10, 10_000);
        assert_eq!(r10, 990_000);

        // At 5% (1.05M): drops 400x to 0.25% (2,500 cSat) — never dead-stops!
        let (b5, r5) = compute_asymptotic_tail_burn(tail_10pct / 2, max_s, tail_10pct, req);
        assert_eq!(b5, 2_500);
        assert_eq!(r5, 997_500);

        // At 1% (210k): drops 10,000x to 0.01% (100 cSat) — still micro-burning!
        let (b1, r1) = compute_asymptotic_tail_burn(max_s / 100, max_s, tail_10pct, req);
        assert_eq!(b1, 100);
        assert_eq!(r1, 999_900);

        // Strictly decreasing rate and never burns to zero
        assert!(b0 > b10 && b10 > b5 && b5 > b1 && b1 > 0);
        let (b_seed, r_seed) = compute_asymptotic_tail_burn(100_000_000, max_s, tail_10pct, req);
        assert_eq!((b_seed, r_seed), (0, req));
    }
}
