export const DCLONE_DECIMALS = 8;
export const DCLONE_UNIT = 100_000_000n; // 10^8 (BTC satoshi precision)
export const DCLONE_GENESIS_SUPPLY = 21_000_000n * DCLONE_UNIT;
export const DEFAULT_DCLONE_MIN_FLOOR = 2_100_000n * DCLONE_UNIT; // 10% hard floor
export const DEFAULT_INITIAL_CREATE_COST = 1_000n * DCLONE_UNIT;
export const DEFAULT_HALVING_INTERVAL = 1_000n;
export const DEFAULT_CREATE_BURN_BPS = 2_000; // 20%
export const DEFAULT_TRADE_FEE_BPS = 100; // 1%
export const DEFAULT_CLONE_SUPPLY = 1_000_000n * DCLONE_UNIT;
export const DEFAULT_CLONE_MIN_FLOOR = 100_000n * DCLONE_UNIT; // 10% hard floor
export const USDC_DECIMALS = 6;
export const USDC_UNIT = 1_000_000n;

export const BTC_HALVING_VAULT_AMOUNT = 10_500_000n * DCLONE_UNIT; // 50% of 21M locked in BTC 4-year halving vault
export const BTC_HALVING_EPOCH_SECS = 126_144_000n; // 4 years (4 * 365 * 86400)

const enc = new TextEncoder();
export const SEEDS = {
  PROTOCOL: enc.encode("protocol"),
  CLONE_POOL: enc.encode("clone_pool"),
  CLONE_MINT: enc.encode("clone_mint"),
  CLONE_DCLONE_VAULT: enc.encode("clone_dclone_vault"),
  CLONE_TOKEN_VAULT: enc.encode("clone_token_vault"),
  CLONE_FEE_VAULT: enc.encode("clone_fee_vault"),
  STABLE_POOL: enc.encode("stable_pool"),
  STABLE_VAULT: enc.encode("stable_vault"),
  STABLE_DCLONE_VAULT: enc.encode("stable_dclone_vault"),
  HALVING_VAULT: enc.encode("halving_vault"),
  HALVING_TOKEN_VAULT: enc.encode("halving_token_vault"),
} as const;

export const DISCRIMINATORS = {
  PROTOCOL: "DC_PROTO",
  CLONE_POOL: "DC_CLONE",
  STABLE_POOL: "DC_STABL",
  HALVING_VAULT: "DC_HVLT1",
} as const;
