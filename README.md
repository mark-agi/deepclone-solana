# DeepClone Solana Protocol (`$DCLONE`)

Solana Local Validator & Devnet R&D prototype implementing a **Bitcoin-grade scarce company master token (`$DCLONE`)** + **per-AI-Clone hard-capped token factory (`deepclone_factory`)** with native **USDC / USDT** compatibility, **BTC-style halving creation cost**, and **hard supply floor anti-exhaustion protection**.

## Key Invariants (Enforced On-Chain in Rust)

1. **BTC-Grade Master Token (`$DCLONE`)**
   - Hard cap: **21,000,000 `$DCLONE`** (`8` decimals, matching BTC satoshi precision).
   - `Mint Authority = None` and `Freeze Authority = None` verified on-chain at `InitializeProtocol` (contract refuses to initialize otherwise).
2. **BTC-Style Halving Model Creation (Never Exhausts Supply)**
   - Initial cost: `1,000 $DCLONE` per AI clone model (`80%` permanently locked as initial pool liquidity + `20%` burned on-chain).
   - Halves every `1,000` AI clones (`1000 → 500 → 250 → ...`).
   - Infinite geometric sum converges strictly to `≤ 2,000,000 $DCLONE` (`< 9.53%`), guaranteeing model creation can **never drain the market or block new model creation**.
   - Each AI clone mints a fixed **1,000,000** token cap and atomically revokes `Mint Authority = None` in the same instruction.
3. **AI Model Usage Double-Burn with Hard Supply Floors (Never Burns to Zero)**
   - Paying `$DCLONE` (or USDC via atomic swap) for AI model usage (`PayForUsage`) splits:
     - **70%** → Creator revenue vault (withdrawable only by clone creator)
     - **20%** → Clone Token buyback & on-chain SPL `Burn`
     - **10%** → `$DCLONE` on-chain SPL `Burn`
   - Hard supply floors: **2,100,000 `$DCLONE` (10%)** and **100,000 Clone Token (10%)**. Once a floor is reached, excess burn cleanly redirects to creator revenue — neither token can ever burn to zero.
4. **Native USDC / USDT Compatibility**
   - Built-in `StablePool` PDA supports bidirectional `USDC/USDT ↔ $DCLONE` swaps and **single-transaction atomic** `USDC → $DCLONE → Clone Token` purchases and AI usage payments (swappable to Jupiter Aggregator on Mainnet).
5. **Zero-Gas Token-Gated Utility Pass**
   - Off-chain read-only RPC check against `clone_pool.access_threshold` unlocks MyDeepClone private chat, voice synthesis, and API quota.

## Quick Commands

```bash
# 1. Rust unit tests + compile Solana SBF binary
cd program
cargo test -- --nocapture
cargo-build-sbf --sbf-out-dir ../target/deploy

# 2. Full local solana-test-validator integration test suite
cd ..
npm run test:local

# 3. Deploy & verify live on Solana Devnet
npm run deploy:devnet

# 4. Run interactive Web Workbench (reads live Devnet state)
cd web
npm run dev
```

> **Compliance Notice**: This repository is strictly a local / Solana Devnet R&D software prototype using zero-value testnet tokens. Mainnet deployment requires proper overseas legal entity structure, formal Legal Opinion, third-party security audit, geo-restrictions, and hardware/multisig signing by the founder.
