# DeepClone Solana (`$DCLONE`) — Implementation Plan

1. **Scaffold project & git hygiene**:
   - Initialize `/Users/mark/.gemini/antigravity/scratch/deepclone-solana/` with `.gitignore` (excluding `.keys/`, `target/`, `node_modules/`, `test-ledger/`).
2. **Build Native Solana Rust Program (`program/`)**:
   - Implement `error.rs`, `math.rs` (with thorough Rust `#[cfg(test)]` unit tests covering halving convergence to ≤ 2M, floor enforcement so supply never reaches 0, and `x*y=k` rounding safety), `state.rs`, `instruction.rs`, `processor.rs`, `lib.rs`.
   - Verify `cargo test` passes 100% and `cargo-build-sbf` produces `target/deploy/deepclone_factory.so`.
3. **Build Shared TypeScript SDK (`sdk/`)**:
   - Implement Borsh serialization/deserialization, PDA derivation, instruction builders, atomic USDC-to-Clone transaction composers, and off-chain quote math.
   - Verify TypeScript build (`tsc --noEmit`).
4. **Run Comprehensive Local Validator Integration Tests (`scripts/test-local.ts`)**:
   - Verify genesis `$DCLONE` rejection if mint authority is NOT revoked, then verify pass once revoked (21,000,000 cap, 8 decimals, `mintAuthority == null`, `freezeAuthority == null`).
   - Verify halving creation cost across epoch boundary (using an explicit small-interval test protocol AND verifying default 1,000-interval protocol): 80% locked + 20% burned, clone mint hard-capped at 1,000,000 with `mintAuthority == null`.
   - Verify duplicate `clone_id` creation fails cleanly.
   - Verify USDC -> `$DCLONE` -> Clone Token atomic buy & reverse sell with slippage protection and 1% fee (50% creator / 50% `$DCLONE` burn).
   - Verify `pay_for_usage` 70/20/10 split: creator fee vault increases, Clone Token `mint.supply` strictly decreases, `$DCLONE` `mint.supply` strictly decreases.
   - Verify Hard Supply Floor enforcement: when supply approaches floor, burning clamps strictly at floor and redirects overflow to creator without reverting or exhausting supply.
   - Verify unauthorized `claim_creator_fees` is rejected; authorized creator claim succeeds.
5. **Deploy & Verify Live on Solana Devnet (`scripts/deploy-and-verify.ts`)**:
   - Generate Devnet-only deployer keypair in `.keys/devnet-deployer.json`, fund via Devnet airdrop, deploy `deepclone_factory.so`.
   - Mint real Devnet `$DCLONE` (21M, revoke mint & freeze), mint Devnet Mock USDC, initialize protocol & USDC/$DCLONE pool, create flagship AI clone tokens, execute real USDC purchase + AI usage burn + creator fee claim.
   - Export verified addresses & transaction hashes to `web/src/config/devnet-deployment.json`.
6. **Build & Verify Web Workbench (`web/`)**:
   - Implement responsive dark/light glassmorphic React + Vite dashboard connected to live Devnet RPC, Phantom/Solflare wallet support, plus live on-chain data inspector & Solscan links.
   - Verify `pnpm run build` passes cleanly and inspect live rendered UI on localhost!
