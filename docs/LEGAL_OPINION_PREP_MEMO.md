# MyDeepClone Protocol (`$DCLONE`) — Overseas Legal Counsel Briefing Memo & Legal Opinion Preparation Pack

> **Purpose**: Structured briefing dossier prepared for licensed overseas Web3 legal counsel (e.g., Cayman Islands Foundation / BVI / Singapore / Switzerland counsel) to review and issue a formal **Utility Token Legal Opinion** prior to any Mainnet token launch or centralized exchange (CEX) listing application.  
> **Disclaimer**: This document is a factual engineering and product briefing prepared for legal counsel review. It is **not** a Legal Opinion and does not constitute legal advice.

---

## 1. Project & Utility Classification Summary

- **Protocol Name**: MyDeepClone Protocol
- **Token Name / Symbol**: `MyDeepClone` (`$DCLONE`)
- **Blockchain**: Solana (SPL Token + Native Rust SBF Program)
- **Primary Functional Utility (Utility-First Design)**:
  1. **50% Usage Discount**: Users in compliant jurisdictions paying for AI clone inference, voice synthesis, and API calls via `$DCLONE` receive a 50% discount relative to standard USDC rates.
  2. **Membership-Free Pay-As-You-Go Access**: Direct access to 20+ public synthetic research/original AI clones without requiring recurring monthly fiat subscriptions.
  3. **AI Clone Creation & Hosting Fee**: Direct payment medium for launching and maintaining custom AI clones.
  4. **Creator Revenue Distribution**: Automated 70% creator revenue share on clone usage.

---

## 2. Key Non-Security / Howey Test Design Facts for Counsel Review

1. **No Profit / Dividend / Equity Rights**:
   - `$DCLONE` confers **zero equity**, **zero voting rights over corporate profits**, **zero fixed yield/interest**, and **zero legal claim** against any operating company's revenues or assets.
2. **Immediate Consumptive Utility Day One**:
   - The MyDeepClone software product (`mydeepclone.com`) is already built and operational prior to Mainnet token issuance; token demand is anchored to concrete software service discounts and usage consumption rather than an unbuilt speculative promise.
3. **Immutable Non-Custodial On-Chain Rules**:
   - Fixed `21,000,000` supply, `Mint Authority = None`, `Freeze Authority = None`, `Metadata isMutable = false`, `50%` locked in a private-keyless 4-year halving PDA vault (`HalvingVault`), and a `10%` unburnable supply floor (`2,100,000`).
4. **No Direct Token Sales on Product Website**:
   - The web application never sells tokens directly, never converts fiat to crypto, and never custodies user private keys or funds.

---

## 3. Jurisdiction Blocking & Dual-Router Technical Controls

Implemented in `deepclone-v2/website`:
1. **Frontend Dual-Router Fail-Closed Gate (`src/geo-compliance.js`)**:
   - Default routes (`/`, `/plans`) hide all wallet UI completely for default/Mainland China traffic.
   - Restricted countries hard-blocked: `CN`, `US`, `KP`, `IR`, `SY`, `CU`, `RU`, `BY`.
   - Wallet controls mount ONLY on compliant global routes with allowlisted jurisdictions.
2. **Backend HTTP 451 Geo-Gate Middleware (`server/solana-wallet-gate.mjs`)**:
   - Inspects trusted edge headers (`cf-ipcountry`, `x-vercel-ip-country`, `x-geo-country`) and returns `HTTP 451 Unavailable For Legal Reasons` unless the request originates from an explicitly allowlisted compliant country.
3. **Mandatory Signed Compliance Attestation (`ATTESTATION_VERSION = 2026-12-v1`)**:
   - Every wallet binding requires checking 3 explicit affirmations (Non-restricted jurisdiction; Utility-only acknowledgment; Non-custodial self-responsibility) and signing the attestation via 0-gas `signMessage`.

---

## 4. Questions for Overseas Web3 Legal Counsel Before Mainnet

1. **Entity Structure**: Confirm optimal separation between the protocol token issuing entity (e.g., Cayman Foundation Company or BVI Business Company) and the software R&D / operations company.
2. **Formal Legal Opinion Scope**: Confirm issuance of a formal signed Legal Opinion suitable for Tier-1/Tier-2 CEX listing reviews (e.g. Gate, Bitget, Bybit, OKX, MEXC) and DEX aggregator verification.
3. **Third-Party Reference Clones IP Boundary**: Confirm strict separation between public-theme synthetic research interfaces (under general `$DCLONE` platform utility) and Phase-2 per-clone tokens (strictly limited to founder-owned, original IP, or written-consent creators).
4. **Regional Payment Compliance**: Confirm strict prohibition of domestic/unlicensed USDT payment gateways; international stablecoin settlement (if any) limited to licensed providers (Circle/Stripe/Coinbase Commerce) under the overseas entity.

---

## 5. Centralized Exchange (CEX) Listing Readiness Checklist (Reference)

For legitimate overseas CEX listings after Mainnet launch:
- [ ] Incorporated overseas issuing entity + KYC/KYB directors (18+ verified)
- [ ] Formal signed Legal Opinion from recognized law firm confirming non-security Utility Token status
- [ ] Completed third-party smart contract security audit report (OtterSec / Sec3 / CertiK / SlowMist / PeckShield)
- [ ] Live Mainnet DEX liquidity (Raydium / Meteora) + organic holder count & daily trading volume tracked on CoinGecko / CoinMarketCap / DexScreener
- [ ] Public Whitepaper, transparent on-chain lockup proofs (`HalvingVault` + LP lock), active GitHub repository, and official X / Telegram / Discord community channels
