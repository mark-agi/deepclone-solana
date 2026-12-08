# DeepClone Solana Dual-Token Protocol (`$DCLONE`) — Design Specification

Date: 2026-12-08  
Status: Approved for Devnet / Local Prototype Implementation  
Workspace: `/Users/mark/.gemini/antigravity/scratch/deepclone-solana`

## 1. Purpose & Design Goals

Build a minimal, high-utility, Bitcoin-grade scarce token protocol on **Solana** (Local Validator + Devnet Testnet R&D prototype) for **MyDeepClone (深度克隆)**:

1. **Company Master Token (`$DCLONE`) with BTC-Grade Hard Scarcity**
   - Hard-capped at **21,000,000 `$DCLONE`** with **8 decimals** (`1 DCLONE = 100,000,000` atomic units, matching Bitcoin's satoshi precision).
   - Genesis script mints exact supply and immediately revokes **`Mint Authority = None`** and **`Freeze Authority = None`**.
   - On-chain `initialize_protocol` **verifies** these exact genesis invariants and refuses to initialize if `$DCLONE` is still mintable or freezable.

2. **Per-AI-Clone Hard-Capped Tokens with BTC-Style Halving Creation Cost**
   - Each AI clone model (`clone_id`) can mint one unique SPL Token with hard cap **1,000,000 tokens** (8 decimals).
   - `Mint Authority` is atomically revoked to `None` inside `create_clone_token`, and `Freeze Authority` is `None`.
   - Creating a clone model consumes `$DCLONE` (`80%` permanently locked as initial pool liquidity + `20%` burned on-chain).
   - Creation cost **halves every `halving_interval` clones** (default `1,000` clones; initial cost `1,000 DCLONE`).
   - **Anti-Exhaustion Guarantee (Creation)**:
     $$\sum_{k=0}^{\infty} 1{,}000 \times \frac{1{,}000}{2^k} = 2{,}000{,}000\text{ DCLONE} \approx 9.52\% \text{ of } 21{,}000{,}000$$
     Even across infinite AI clone creations, creation locks + burns can **never exceed 9.53% of total supply** and can never drain the market or block new model creation.

3. **Usage Consumption & Double-Burn with Hard Supply Floors (Never Burns to Zero)**
   - Users spend `$DCLONE` (or USDC/USDT via atomic swap) when using an AI clone model (`pay_for_usage`):
     - **70%** → Creator revenue vault (claimable anytime by clone creator).
     - **20%** → Protocol buys back that Clone Token from the clone pool and executes SPL `Burn`.
     - **10%** → Protocol executes SPL `Burn` on `$DCLONE`.
   - **Anti-Exhaustion Guarantee (Burning)**:
     - `$DCLONE` Hard Supply Floor: **2,100,000 `$DCLONE`** (`10%` of genesis cap).
     - Each Clone Token Hard Supply Floor: **100,000 tokens** (`10%` of cap).
     - Every burn passes through `safe_burn_amount(current_supply, planned_burn, floor)`. Any burn portion that would cross the floor is **not burned**; instead it redirects cleanly to creator revenue (for `$DCLONE`) or skips buyback to creator (for Clone Token). Neither token can ever burn to zero.

4. **Native USDC / USDT Compatibility**
   - Includes a native on-chain `StablePool` PDA (`USDC/USDT <-> $DCLONE`, constant product `x*y=k`, `0.30%` LP fee retained in pool) so Devnet users can pay directly with Mock USDC/USDT in a single atomic transaction (`swap_stable_to_dclone` + `buy_clone_token` or `pay_for_usage`).
   - Mainnet migration path swaps this first leg directly to Jupiter Aggregator for official Solana USDC and USDT liquidity.

5. **Zero-Friction Utility Access Pass**
   - Each `ClonePool` stores an `access_threshold` (e.g. `100` Clone Tokens).
   - Any web client or `MyDeepClone` backend reads the holder's SPL token balance off-chain via read-only RPC (zero gas) to unlock private chat, voice TTS, and API access.

---

## 2. Architecture & Component Boundaries

### 2.1 Solana On-Chain Program (`program/`, Native Rust SBF)
Chosen native `solana-program` + `spl-token` + `borsh` compiled via `cargo-build-sbf` (Agave 4.2.1 / platform-tools v1.54):
- Compact binary (~100–150 KB) for low Devnet rent.
- Zero macro/version conflicts with Agave 4.x.
- Explicit signer, owner, mint, PDA seed, and `u128` checked math checks.

#### State Accounts (PDAs)
1. **`ProtocolState`** — seeds: `["protocol", dclone_mint]`
   - `bump: u8`
   - `authority: Pubkey` (deployer / governance reference; cannot mint or steal vault funds)
   - `dclone_mint: Pubkey`
   - `initial_create_cost: u64` (default `1_000 * 10^8`)
   - `halving_interval: u64` (default `1_000`)
   - `create_burn_bps: u16` (default `2_000` = 20%)
   - `trade_fee_bps: u16` (default `100` = 1%, split 50% creator / 50% `$DCLONE` burn)
   - `usage_creator_bps: u16` (default `7_000` = 70%)
   - `usage_clone_burn_bps: u16` (default `2_000` = 20%)
   - `usage_dclone_burn_bps: u16` (default `1_000` = 10%)
   - `dclone_min_supply_floor: u64` (default `2_100_000 * 10^8`)
   - `clone_token_supply: u64` (default `1_000_000 * 10^8`)
   - `clone_min_supply_floor: u64` (default `100_000 * 10^8`)
   - `total_clones: u64`
   - `total_dclone_locked: u64`
   - `total_dclone_burned: u64`
   - `total_usage_calls: u64`

2. **`ClonePool`** — seeds: `["clone_pool", protocol_pda, clone_id_hash]`
   - `bump: u8`
   - `protocol: Pubkey`
   - `creator: Pubkey`
   - `clone_id_hash: [u8; 32]` (SHA-256 of `clone_id`)
   - `clone_index: u64`
   - `clone_mint: Pubkey` (PDA seeds: `["clone_mint", clone_pool_pda]`)
   - `dclone_vault: Pubkey` (PDA seeds: `["clone_dclone_vault", clone_pool_pda]`)
   - `clone_vault: Pubkey` (PDA seeds: `["clone_token_vault", clone_pool_pda]`)
   - `creator_fee_vault: Pubkey` (PDA seeds: `["clone_fee_vault", clone_pool_pda]`)
   - `access_threshold: u64`
   - `name: String` (max 32 bytes)
   - `symbol: String` (max 12 bytes)
   - `uri: String` (max 128 bytes)
   - `dclone_locked_at_creation: u64`
   - `dclone_burned_at_creation: u64`
   - `total_volume_dclone: u64`
   - `total_usage_calls: u64`
   - `total_usage_dclone: u64`
   - `total_clone_burned: u64`
   - `total_dclone_burned: u64`
   - `total_creator_fees_earned: u64`

3. **`StablePool`** — seeds: `["stable_pool", protocol_pda, stable_mint]`
   - `bump: u8`
   - `protocol: Pubkey`
   - `stable_mint: Pubkey` (Mock USDC or Mock USDT on Devnet)
   - `stable_vault: Pubkey` (PDA seeds: `["stable_vault", stable_pool_pda]`)
   - `dclone_vault: Pubkey` (PDA seeds: `["stable_dclone_vault", stable_pool_pda]`)
   - `fee_bps: u16` (default `30` = 0.30%, retained in pool)
   - `total_volume_stable: u64`

#### Instructions
1. `InitializeProtocol { initial_create_cost, halving_interval, create_burn_bps, trade_fee_bps, dclone_min_supply_floor, clone_token_supply, clone_min_supply_floor }`
2. `InitializeStablePool { fee_bps, initial_stable_amount, initial_dclone_amount }`
3. `SwapStableForDclone { amount_in_stable, min_out_dclone }`
4. `SwapDcloneForStable { amount_in_dclone, min_out_stable }`
5. `CreateCloneToken { clone_id_hash, name, symbol, uri, access_threshold }`
6. `BuyCloneToken { amount_in_dclone, min_out_clone }`
7. `SellCloneToken { amount_in_clone, min_out_dclone }`
8. `PayForUsage { amount_dclone }`
9. `ClaimCreatorFees`

### 2.2 Shared TypeScript SDK (`sdk/`)
- Exact Borsh codecs matching `program/src/state.rs` and `program/src/instruction.rs`.
- PDA derivation helpers.
- Off-chain math mirror for instant UI quotes (halving schedule, price impact, expected burn, floor warning).
- Atomic multi-instruction helpers:
  - `buildBuyCloneWithStableTx` (`SwapStableForDclone` + `BuyCloneToken`)
  - `buildPayUsageWithStableTx` (`SwapStableForDclone` + `PayForUsage`)

### 2.3 Deployment & Verification Scripts (`scripts/`)
- `test-local.ts`: Boots `solana-test-validator` with compiled `.so` loaded, runs complete end-to-end test matrix covering every invariant and negative security check.
- `deploy-and-verify.ts`: Deploys compiled program to **Solana Devnet**, creates `$DCLONE` (21M hard cap, revokes mint & freeze), creates Mock USDC, initializes Protocol + StablePool, creates flagship clone tokens (e.g. `$ATLAS`, `$MARKAI`), executes real on-chain USDC purchase + AI usage double-burn + creator claim, verifies on-chain state & Solscan Devnet signatures, and writes `web/src/config/devnet-deployment.json`.

### 2.4 Interactive Web Workbench (`web/`, React + Vite + TypeScript)
- Connects live to **Solana Devnet** (or local validator) reading real on-chain accounts.
- Supports **Phantom / Solflare** browser wallet signing + built-in **Devnet Burner Test Wallet** mode (generates a browser-side Devnet-only ephemeral wallet and requests Devnet test SOL/USDC/DCLONE faucet or inspects live chain state immediately even if Phantom isn't installed yet!).
- 4 clean panels:
  1. **BTC-Grade Scarcity Dashboard**: live 21M cap, current real `mint.supply`, cumulative burned, `Mint Authority = REVOKED` & `Freeze Authority = REVOKED` live verification badges, supply floor bar (`2.1M` floor), and **Next Halving Countdown**.
  2. **AI Clone Launchpad**: create a new clone token in one click showing exact current halving lock + creation burn.
  3. **USDC / `$DCLONE` Trade & AI Usage Simulator**: toggle USDC or `$DCLONE` payment, buy/sell clone tokens, simulate AI model usage call and watch live on-chain burn + creator revenue + Token-Gated Pass auto-unlock!
  4. **On-Chain Evidence Drawer**: live Program ID, `$DCLONE` Mint, Mock USDC Mint, and clickable Solscan Devnet links for every transaction.

---

## 3. Compliance & Safety Boundaries
- Strictly **Local Validator + Solana Devnet Testnet** (zero real monetary value).
- Private keys for Devnet testing stored only under `.keys/` (gitignored) and never committed or exposed.
- Mainnet launch explicitly deferred until proper overseas legal structure, formal Legal Opinion, security audit, and Mark's hardware/multisig signing.
