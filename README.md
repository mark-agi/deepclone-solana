<p align="center">
  <img src="./assets/mydeepclone-logo-1024.png" width="148" height="148" alt="MyDeepClone ($DCLONE) Logo" />
</p>

<h1 align="center">MyDeepClone Protocol (<code>$DCLONE</code>)</h1>

<p align="center">
  <strong>Bitcoin-Grade Hard Scarcity Meets Real AI Clone Utility on Solana</strong><br/>
  21,000,000 Hard Cap · Mint &amp; Freeze Permanently Revoked · 50% 4-Year BTC Halving Lock Vault · Permanent 50% Off AI Clones
</p>

<p align="center">
  <a href="./docs/WHITEPAPER_ZH_EN.md"><strong>Whitepaper (中 / EN)</strong></a> ·
  <a href="./docs/SECURITY_AUDIT_REPORT.md"><strong>Security Self-Audit</strong></a> ·
  <a href="./docs/LEGAL_OPINION_PREP_MEMO.md"><strong>Compliance &amp; Geo-Gate</strong></a> ·
  <a href="https://solscan.io/account/FjDJW2xvZXZik5hqu4YN6sXeY91XNWCXXF1q3mfPx273?cluster=devnet"><strong>Live Devnet Program (Solscan)</strong></a>
</p>

---

## Why MyDeepClone (`$DCLONE`)?

Access to authentic human judgment, voice, and accumulated life wisdom becomes rarer as time moves forward. **MyDeepClone Protocol (`$DCLONE`)** anchors real AI Clone usage to **immutable, Bitcoin-grade on-chain monetary rules** on Solana:

- **Permanent 50% Discount**: Pay with `$DCLONE` for AI clone conversations, voice synthesis, and API calls at **50% off standard USDC rates**.
- **Membership-Free Direct Access**: Chat directly with **20+ public AI clones** without recurring monthly subscription barriers.
- **Flexible Personal Clone Creation**: Create and host custom AI clones directly with `$DCLONE`.
- **Bitcoin-Grade Hard Cap & Zero Admin Backdoors**:
  - `21,000,000` fixed cap (`8` decimals — exact BTC satoshi precision).
  - `InitializeProtocol` enforces on-chain that **`Mint Authority == None`** and **`Freeze Authority == None`** before the protocol can even start.
  - Immutable Metaplex metadata (`name = MyDeepClone`, `symbol = DCLONE`, `isMutable = false`).
- **50% Locked in an Immutable BTC 4-Year Halving Vault PDA**: `10,500,000 $DCLONE` locked in a private-keyless Solana PDA releasing along Bitcoin's exact 4-year halving curve (`50% → 25% → 12.5% → ...`).
- **Programmed Self-Destruct Burn + Dual Anti-Exhaustion Guards**:
  - Every usage payment executes `70%` creator revenue + `20%` clone buyback & burn + `10%` `$DCLONE` SPL `Burn`.
  - Protected by a **10% unburnable supply floor (`2,100,000 $DCLONE`)** and **BTC-halving creation cost** (`≤ 9.53%` infinite sum)—guaranteeing supply can **never burn to zero** and model creation can **never lock out circulation**.

---

## Verified Public Solana Devnet Deployment

| Component | Devnet Address | Verification |
| --- | --- | --- |
| **Smart Contract (`deepclone_factory`, SBPF v3)** | `FjDJW2xvZXZik5hqu4YN6sXeY91XNWCXXF1q3mfPx273` | [Solscan](https://solscan.io/account/FjDJW2xvZXZik5hqu4YN6sXeY91XNWCXXF1q3mfPx273?cluster=devnet) |
| **Metaplex Branded Mint (`MyDeepClone` / `DCLONE`, Immutable)** | `CaHDTtdH9Anphq7qPu6B7uF66pTGJnx1wPuMzFSFmLd2` | [Solscan](https://solscan.io/token/CaHDTtdH9Anphq7qPu6B7uF66pTGJnx1wPuMzFSFmLd2?cluster=devnet) |
| **Active Protocol `$DCLONE` Mint (`Mint=None`, `Freeze=None`)** | `5bFG2XduYYaAQRcuoHDEq3e97qFuSwgHfJ3v2STsdazQ` | [Solscan](https://solscan.io/account/5bFG2XduYYaAQRcuoHDEq3e97qFuSwgHfJ3v2STsdazQ?cluster=devnet) |
| **BTC 4-Year Halving Lock Vault PDA (`10,500,000 $DCLONE`)** | `2en15ovCnBUCsi5tKe1iocXmma3oc7whRRjBr6SpQBi4` | [Solscan](https://solscan.io/account/2en15ovCnBUCsi5tKe1iocXmma3oc7whRRjBr6SpQBi4?cluster=devnet) |
| **Founder Hardware Wallet Beneficiary (`8,000,000 $DCLONE`)** | `3YPErnU52Y8VXSFzT7Uhu4ZMfechnUrncMxJZwD3HUQP` | [Solscan](https://solscan.io/account/3YPErnU52Y8VXSFzT7Uhu4ZMfechnUrncMxJZwD3HUQP?cluster=devnet) |

---

## Repository Architecture

```text
deepclone-solana/
├── assets/                   # Official 1024x1024 Infinity (∞) Logo PNG/SVG & Metaplex metadata.json
├── docs/
│   ├── WHITEPAPER_ZH_EN.md   # Full Bilingual Whitepaper v1.0
│   ├── SECURITY_AUDIT_REPORT.md
│   ├── LEGAL_OPINION_PREP_MEMO.md
│   └── GITHUB_AND_X_LAUNCH_KIT.md
├── program/                  # Native Rust Solana SBF v3 Smart Contract (zero Anchor bloat, 190 KB)
├── sdk/                      # Zero-bloat TypeScript Borsh SDK & exact math quotes
├── scripts/                  # Local validator tests, paced Devnet deployer, Metaplex minter, hardware sweep
└── web/                      # Live Solana Devnet Scarcity Dashboard & Clone Workbench
```

## Build, Test & Verify Locally

```bash
# 1. Rust unit tests (4/4: halving convergence, 4-yr BTC vault curve, 10% supply floor, AMM k-invariant)
cd program && cargo test -- --nocapture

# 2. Compile SIMD-0500 compliant SBPF v3 bytecode
cargo-build-sbf --arch v3 --sbf-out-dir ../target/deploy

# 3. Full 8-suite integration tests on real local solana-test-validator
cd .. && npm run test:local

# 4. Run interactive Web Workbench connected live to Solana Devnet
cd web && npm run dev
```

---

## Compliance & Risk Notice
This repository currently runs on **Localnet and Solana Devnet (zero-value testnet)** for engineering verification and security review. `$DCLONE` is designed exclusively as a non-custodial software utility discount token for compliant jurisdictions (unavailable in Mainland China, restricted US states, and sanctioned jurisdictions). Formal third-party security audit and licensed overseas Legal Opinion are required prior to any Mainnet deployment.
