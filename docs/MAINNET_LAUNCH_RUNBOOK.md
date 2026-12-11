# MyDeepClone Protocol (`$DCLONE`) — Solana Mainnet-Beta Hardware-Wallet Genesis Runbook

> **STRICT SAFETY NOTICE**: This document is an **operator runbook for future human execution ONLY**.  
> **NEVER** run Mainnet-Beta deployment commands, spend real SOL, mint Mainnet tokens, or create real DEX liquidity pools until **ALL 8 Pre-Flight Gates** below are signed off by Mark in person. Every Mainnet signing step involving treasury, mint authority revocation, or vault beneficiary ownership MUST be signed on Mark's hardware wallet (`Solana 1Mark` / Ledger / Squads Multisig).

---

## 1. Mandatory Pre-Flight Gates (DO NOT SKIP)

| # | Gate | Required Evidence Before Proceeding | Status |
|---|---|---|---|
| 1 | **External Security Audit Passed** | Final signed PDF report from SlowMist / PeckShield / Sec3 / OtterSec with **0 Critical / 0 High** open issues, pinned to exact git commit SHA | Pending (`AUDIT_OUTREACH_RFQ.md`) |
| 2 | **Signed Overseas Legal Opinion** | Final signed Non-Security Utility Token Legal Opinion + Offshore Issuer Entity (Cayman/BVI/SG) active | Pending (`LEGAL_COUNSEL_OUTREACH_BRIEF.md`) |
| 3 | **Live Dual-Router Compliance Verified** | `mydeepclone.com` default/CN/US route hides 100% wallet UI; backend enforces `HTTP 451`; counsel-approved Terms live | Live on Devnet/Prod (`mydeepclone.com`) |
| 4 | **Fresh Mainnet Key Hygiene** | Brand-new hardware-backed / offline Mainnet keypairs — **NEVER** reuse `.keys/devnet-deployer.json` on Mainnet | Pending |
| 5 | **Hardware Wallet Readiness** | Mark's hardware wallet (`Solana 1Mark`: `3YPErnU52Y8VXSFzT7Uhu4ZMfechnUrncMxJZwD3HUQP`, or dedicated Squads v4 2-of-3 multisig) verified via a `0.01 SOL` test receive & sign | Ready to verify |
| 6 | **Dedicated Mainnet RPC** | Paid Helius / QuickNode / Triton Mainnet RPC endpoint provisioned (never rely on rate-limited public `api.mainnet-beta.solana.com` for production) | Pending |
| 7 | **Mainnet Gas & Rent Budget** | ~`3.5 – 5.0 SOL` funded into isolated Mainnet deployer wallet (program rent ~`1.5 SOL` for ~`195 KB` SBPF binary + metadata/PDA rent + tx fees) | Pending |
| 8 | **Immutable Logo & Metadata Hosted** | `https://mydeepclone.com/assets/mydeepclone-logo-1024.png` + `https://mydeepclone.com/assets/dclone-metadata.json` verified `HTTP 200` (plus Arweave/IPFS permanent mirror pinned) | `mydeepclone.com` Live; mirror before Mainnet |

---

## 2. Mainnet Wallet Architecture & Token Allocation Map

Total Genesis Supply: **`21,000,000.00000000 $DCLONE`** (`8` decimals, `2,100,000,000,000,000 cSat`).

| Allocation Bucket | Share | Amount (`$DCLONE`) | Mainnet Custody / Control | Immutability Rule |
|---|---:|---:|---|---|
| **BTC 4-Year Halving Lock Vault** | **50.0%** | `10,500,000` | On-chain `HalvingVault` PDA (Beneficiary: Mark Hardware Wallet / Squads) | Time-locked by Solana Clock; 4-year halving curve (`50% / 25% / 12.5% ...`) |
| **DEX Initial Liquidity & Market Depth** | **30.0%** | `6,300,000` | Raydium CPMM / Meteora DLMM LP (`$DCLONE / USDC` or `$DCLONE / SOL`) | LP tokens permanently burned or locked (`12–36+` months) with public Solscan proof |
| **Founder / Ecosystem Cold Treasury** | **15.0%** | `3,150,000` | Mark Hardware Wallet (`Solana 1Mark` / Squads v4 Multisig) | Cold storage; public transparency address listed in GitHub & Whitepaper |
| **Early Airdrop & Trial Experience Pool** | **5.0%** | `1,050,000` | Dedicated segregated hot/multisig distribution wallet (`Wave 1` capped at `0.05%` = `10,500`) | Distributed strictly on opt-in usage waves (zero unsolicited spam drops) |
| **Mint & Freeze Authorities** | — | — | **`None` (Permanently Revoked at Genesis)** | Cryptographically impossible to mint above `21,000,000` or freeze user wallets |

> **Note**: Exact Mainnet percentage splits between DEX LP, Founder Cold Treasury, and Airdrop Reserve should be finalized with overseas legal counsel before Stage 2 execution.

---

## 3. Step-by-Step Mainnet Execution Sequence (Human-Controlled)

### Stage 0 — Deterministic Build Verification (Audited Commit Only)

```bash
# 1. Checkout the exact git commit SHA referenced in the signed external audit report
git checkout <AUDITED_COMMIT_SHA>
git status --short # Must be 100% clean

# 2. Re-run all unit tests and local validator E2E suites
cargo test --manifest-path program/Cargo.toml
npm run test:local

# 3. Build deterministic Mainnet SBPF binary and record SHA-256 checksum
cargo build-sbf --manifest-path program/Cargo.toml
shasum -a 256 program/target/deploy/deepclone_protocol.so
```

Verify the SHA-256 hash matches the audited artifact before continuing.

---

### Stage 1 — Deploy Native Rust Program to `mainnet-beta`

```bash
# Point Solana CLI to your dedicated Mainnet RPC (Helius / Triton / QuickNode)
solana config set --url "<MAINNET_RPC_URL>"
solana config set --keypair <ISOLATED_MAINNET_DEPLOYER_KEYPAIR>

# Confirm balance >= 4 SOL before deploying
solana balance

# Deploy program
solana program deploy program/target/deploy/deepclone_protocol.so \
  --program-id <MAINNET_PROGRAM_KEYPAIR> \
  --with-compute-unit-price 50000

# Verify deployed bytecode & upgrade authority
solana program show <MAINNET_PROGRAM_ID>
```

**Post-Deploy Authority Hardening (Recommended)**:
- Transfer program upgrade authority to a **Squads v4 hardware-wallet multisig** (`solana program set-upgrade-authority <MAINNET_PROGRAM_ID> --new-upgrade-authority <SQUADS_VAULT_PUBKEY>`), OR after a 30-day stability window make the program permanently immutable (`--final`).

---

### Stage 2 — Genesis `$DCLONE` SPL Token + Immutable Metaplex Metadata + Authority Revocation

> Execute Stage 2 in **one uninterrupted genesis window** and publish every transaction signature in `MAINNET_PROOFS.md`.

```bash
# 1. Create SPL Token Mint with 8 decimals (BTC Satoshi / cSat precision)
spl-token create-token --decimals 8 <MAINNET_MINT_KEYPAIR>

# 2. Create deployer ATA & mint EXACTLY 21,000,000 $DCLONE
spl-token create-account <MAINNET_MINT_ADDRESS>
spl-token mint <MAINNET_MINT_ADDRESS> 21000000

# 3. Attach IMMUTABLE Metaplex Token Metadata (name="MyDeepClone", symbol="DCLONE", isMutable=false)
# Ensure metadata URI points to permanent Arweave/IPFS + mydeepclone.com mirror BEFORE setting isMutable=false!
# Run verified metadata script pointed at mainnet-beta with --immutable

# 4. IMMEDIATELY & PERMANENTLY REVOKE MINT AND FREEZE AUTHORITIES
spl-token authorize <MAINNET_MINT_ADDRESS> mint --disable
spl-token authorize <MAINNET_MINT_ADDRESS> freeze --disable

# 5. Independently verify on-chain that both authorities are null
spl-token display <MAINNET_MINT_ADDRESS>
# MUST SHOW: Mint authority: (not set)  |  Freeze authority: (not set)  |  Supply: 21000000
```

---

### Stage 3 — Lock 50% in `HalvingVault` PDA & Transfer Cold Treasury to Hardware Wallet

```bash
# 1. Initialize ProtocolState + HalvingVault PDA on Mainnet pointing beneficiary to Mark's Hardware Wallet:
#    3YPErnU52Y8VXSFzT7Uhu4ZMfechnUrncMxJZwD3HUQP (verify address on Ledger physical screen!)
# 2. Deposit exactly 10,500,000 $DCLONE (50%) into HalvingVault PDA
# 3. Transfer Founder Cold Treasury allocation directly to Mark's Hardware Wallet / Squads Multisig
# 4. Transfer Early Airdrop Pool into dedicated segregated distribution wallet
# 5. Verify deployer hot wallet holds ONLY the exact DEX LP seed (or 0 after LP creation)
```

**Hardware Wallet Verification Checklist (Mark on Physical Device)**:
- Verify every destination address character-by-character on the physical hardware wallet screen (never rely solely on clipboard!).
- Confirm `Solscan` Mainnet page displays:
  - Name: `MyDeepClone`, Symbol: `DCLONE`, Logo: `∞`
  - Max Supply: `21,000,000`
  - Mint Authority: `Disabled`
  - Freeze Authority: `Disabled`
  - Metadata: `Immutable`
  - Top Holder #1 (`50%`): `HalvingVault PDA` (on-chain time-locked contract)

---

### Stage 4 — Flip `mydeepclone.com` Production Website to `mainnet-beta`

1. Update `website/src/solana-protocol-config.json` in the `MyDeepClone` frontend repo:
   - `network`: `"mainnet-beta"`
   - `rpcUrl`: Dedicated Mainnet read RPC endpoint
   - `programId`, `dcloneMint`, `halvingVault.tokenVaultPda`: Official Mainnet addresses
2. Update `/etc/nginx/sites-enabled/deep-clone` CSP `connect-src` to allow ONLY the exact Mainnet RPC origin.
3. Run `npm test && npm run build`, deploy atomically with timestamped backup, and run live Dual-Router smoke tests:
   - Default/CN/US `https://mydeepclone.com/plans` → **0 wallet UI**, backend **HTTP 451**
   - Compliant `https://mydeepclone.com/plans?region=compliant&country=SG` → live Mainnet balance & supply readback + 3-checkbox Ed25519 signature check.

---

### Stage 5 — DEX Liquidity, Public Indexing & Organic CEX Listing Track

1. **DEX Pool Launch (Raydium CPMM / Meteora DLMM)**:
   - Pair: **`$DCLONE / USDC`** (preferred because `$DCLONE` is anchored to **50% off USDC AI compute rates**) or `$DCLONE / SOL`.
   - Lock or permanently burn LP tokens immediately and publish the LP lock TX on GitHub + X.
2. **Ecosystem Indexing & Transparency (Week 1 post-DEX)**:
   - Verify token profile on **Solscan**, **Jupiter Token List (Verified)**, **DexScreener** (enhanced token info + logo + GitHub + X + whitepaper), **Birdeye**, **CoinGecko**, and **CoinMarketCap**.
3. **CEX Listing Progression (Organic Volume First)**:
   - **Phase A (Tier-2 CEXs — Gate.io, Bitget, MEXC)**: Submit signed External Audit PDF + signed Legal Opinion PDF + live `mydeepclone.com` product metrics + organic DEX daily volume & holder distribution.
   - **Phase B (Tier-1 CEXs — OKX, Bybit, Kraken, etc.)**: Leverage verified real-world AI compute burn volume (`mydeepclone.com` on-chain burn stats), transparent HalvingVault supply telemetry, and clean compliance record.

---

## 4. Emergency Incident & Rollback Protocol

- **Website Incident**: Restore `/tmp/deep-clone-backup-<TIMESTAMP>.tar.gz` on `tokyo`, verify `nginx -t && systemctl reload nginx && systemctl restart deep-clone-auth`.
- **Geo-Compliance Emergency Kill-Switch**: Unset or empty `DEEP_CLONE_COMPLIANT_COUNTRIES` or toggle frontend compliant router off → backend immediately fails closed to `HTTP 451` globally while core non-crypto AI clone services on `mydeepclone.com` remain 100% uninterrupted.
- **On-Chain Transparency**: Because `Mint=None`, `Freeze=None`, and `HalvingVault` are immutable by design, never claim the ability to freeze or reverse user-owned `$DCLONE` transfers; publish all incident updates transparently on `github.com/mark-agi/deepclone-solana` and `@leiaohua`.
