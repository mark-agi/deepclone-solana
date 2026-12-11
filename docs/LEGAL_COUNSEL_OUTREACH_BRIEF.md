# MyDeepClone Protocol (`$DCLONE`) — Overseas Legal Opinion & Compliance Counsel Brief

> **Document Purpose**: Ready-to-send intake dossier and inquiry templates for overseas Web3 legal counsel (Cayman Islands / BVI / Singapore) to issue a formal **Token Classification (Non-Security Utility) Legal Opinion** and review our Dual-Router geo-compliance framework prior to Solana Mainnet-Beta launch.  
> **Important Boundary**: This document is a factual technical & structural brief prepared for qualified external legal counsel. It is **not** legal advice. No Mainnet token sale, DEX pool, or public financial offering occurs until signed external legal counsel review is completed.

---

## 1. Protocol & Operating Entity Fact Sheet

| Field | Details |
|---|---|
| **Software Platform** | MyDeepClone (`https://mydeepclone.com`) — live AI digital-clone & multi-model inference platform (`20+` live public AI clones; Claude / GPT / Gemini routing) |
| **Token Name & Ticker** | MyDeepClone (`$DCLONE`) — currently **Solana Devnet Testnet Only** (`v1.0.0`, zero monetary value) |
| **Founder / Contact** | Mark (Lei Aohua / 雷傲华) · `leiaohua20080828@gmail.com` · X: `@leiaohua` |
| **Public Open-Source Repo** | `https://github.com/mark-agi/deepclone-solana` (Release `v1.0.0`, MIT/Apache-2.0) |
| **Bilingual Whitepaper** | `docs/WHITEPAPER_ZH_EN.md` |
| **Token Supply & Immutability** | Fixed `21,000,000` hard cap (`8` decimals / `cSat`), Mint Authority permanently revoked (`None`), Freeze Authority permanently revoked (`None`), Metaplex metadata immutable (`isMutable=false`) |
| **On-Chain Supply Lock** | `50%` (`10,500,000 $DCLONE`) locked on-chain in a 4-year BTC-style halving PDA (`HalvingVault`); Era 2 asymptotic final-10% burn floor (`2,100,000` threshold, `1 DCLONE` eternal seed) |

---

## 2. Core Consumptive Utility Thesis (Non-Security Positioning)

`$DCLONE` is architected strictly as a **pre-paid software compute & access utility token** consumed inside a live, functioning AI product (`mydeepclone.com`) from Day 1 — **not** a fundraising promise for unbuilt software:

1. **Direct Consumptive Software Utility (Live Today on Devnet)**:
   - **Permanent 50% Compute Discount**: Users in compliant jurisdictions who pay with `$DCLONE` receive **50% off** standard USDC API/inference rates across Claude, GPT, and Gemini models on `mydeepclone.com`.
   - **Membership-Free Public Clone Access**: Binding a `$DCLONE` wallet bypasses recurring monthly subscription walls to access `20+` live public AI clones directly on a pay-as-you-go basis.
   - **Flexible Clone Creation**: Users may spend `$DCLONE` to publish and customize personal AI clones.
2. **Explicit Anti-Security Design Safeguards**:
   - **Zero Equity / Zero Dividends / Zero Profit-Sharing**: `$DCLONE` confers no shares, no voting rights in any operating company, no claim on company revenue, and no promise of buybacks or guaranteed financial return.
   - **Closed-Loop Compute Relay Settlement**: Tokens spent in usage are either programmatically burned by smart contract or routed directly to real API compute relays and verified clone creators for actual service delivery.
   - **No Public ICO / No Unregistered Presale**: No retail fundraising promise; planned Mainnet entry focuses on audited utility circulation, transparent DEX liquidity (in compliant jurisdictions), and strict utility messaging.

---

## 3. Live Technical Geo-Compliance Architecture (Already Deployed on `mydeepclone.com`)

Counsel may inspect our live production dual-router enforcement directly on `https://mydeepclone.com`:

| Layer | Implemented Control | Verification |
|---|---|---|
| **Default / CN / US / Sanctioned Frontend Route** | **Fail-Closed Zero Exposure**: On `/`, `/plans`, and restricted jurisdictions (`CN`, `US`, `KP`, `IR`, `SY`, `CU`, `RU`, `BY`), **100% of Solana wallet buttons, `$DCLONE` banners, and Web3 copy are unmounted from the DOM**. | Visit `https://mydeepclone.com/plans` (zero crypto UI) |
| **Compliant Global Router** | Wallet UI mounts **only** on allowlisted jurisdictions (`SG`, `CH`, `AE`, `GB`, `CA`, `AU`, `NZ`, `DE`, `FR`, `NL`, `IE`, `SE`, `NO`, `KR`, `MY`, `JP`) via verified geo routing (`/global` or compliant jurisdiction route). | `src/geo-compliance.js` |
| **Backend HTTP 451 Geo-Gate** | Self-contained server middleware (`server/solana-wallet-gate.mjs`) checks edge geo headers (`cf-ipcountry`, `x-vercel-ip-country`, `x-geo-country`) fail-closed and returns **HTTP `451 Unavailable For Legal Reasons`** for missing or restricted headers. | `server/solana-wallet-gate.mjs` |
| **3-Checkbox Signed Compliance Attestation** | Before binding any wallet, compliant-region users must check 3 explicit declarations (`confirmNotRestricted`, `confirmUtilityOnly`, `confirmNonCustodial`, version `2026-12-v1`) and sign an Ed25519 message via Phantom/Solflare/OKX/Backpack. | `src/SolanaWalletModal.jsx` |
| **Strict Non-Custodial Boundary** | Platform never generates, transmits, or stores user private keys or seed phrases. | Verified in client/server code |

---

## 4. Specific Legal Deliverables Requested from Counsel

We seek a fixed-fee or phased engagement covering:

1. **Issuer Entity Structuring Recommendation**:
   - Compare **Cayman Islands Foundation Company** vs **BVI Business Company** vs **Singapore Foundation/Entity** for issuing `$DCLONE` and separating protocol issuance from operating software/compute entities.
2. **Formal Signed Legal Opinion (Token Classification / Non-Security Memorandum)**:
   - Formal legal opinion suitable for Solana Mainnet launch, DEX transparency, and Tier-1/Tier-2 CEX listing compliance desks (OKX, Bybit, Gate, Bitget, HashKey), analyzing `$DCLONE` under applicable frameworks (e.g., Singapore MAS SFA/PSA, US Howey risk mitigation via hard US geo-blocking, EU MiCA utility token classification).
3. **Website Terms of Service, Risk Disclosures & Attestation Sign-Off**:
   - Review our `2026-12-v1` 3-checkbox attestation text, geo-blocking allowlist/blocklist (`CN`/`US`/OFAC), and stablecoin (`USDC`/`USDT`) payment compliance boundaries for compliant overseas users.
4. **Public Communications & Airdrop Compliance Guidelines**:
   - Confirm safe marketing phrasing for X / GitHub / whitepaper (strictly utility-focused, zero return expectations) and legal guardrails for our `0.05%` early trial distribution & future Mainnet liquidity pool seeding.

---

## 5. Shortlist of Specialized Web3 Law Firms

| Jurisdiction | Recommended Firms to Contact | Notes |
|---|---|---|
| **Singapore (APAC + Global CEX Gold Standard)** | **Drew & Napier**, **Rajah & Tann**, **Holland & Marie**, **CNPLaw** | Strong MAS PSA/SFA utility-token opinion track record; many have bilingual Mandarin/English partners |
| **Cayman Islands / BVI (Offshore Issuer Standard)** | **Walkers**, **Ogier**, **Harneys**, **Campbells**, **Carey Olsen** | Industry-standard Cayman Foundation / BVI token issuer setup + legal opinions |
| **Hong Kong / Cross-Border Bilingual Web3 Boutiques** | **Mankun (曼昆)** (overseas desk), **DeHeng / Zhong Lun HK Web3**, **Sygna / Asia Web3 Boutiques** | Fast Mandarin communication for initial structuring & referrals to Cayman/SG sign-off counsel |

---

## 6. Copy-Paste Outreach Email — English (Singapore / Cayman / BVI Counsel)

**Subject**: `[Legal Opinion Inquiry] Utility Token Classification & Issuer Structuring — MyDeepClone ($DCLONE, Solana)`

```text
Dear [Firm Name] Web3 / Digital Assets Practice,

I am Mark (Lei Aohua), founder of MyDeepClone (https://mydeepclone.com), an operational AI digital-clone platform serving 20+ public AI personas with multi-model LLM inference (Claude / GPT / Gemini).

We have open-sourced our Solana Devnet protocol (MyDeepClone Protocol / $DCLONE, v1.0.0) and are preparing for a compliant Solana Mainnet-Beta launch. We would like to engage counsel for:

1. Offshore issuer structuring advice (Cayman Foundation vs. BVI vs. Singapore) separating the protocol token from our operating software business;
2. A formal signed Token Classification / Non-Security Utility Legal Opinion suitable for Mainnet launch and future exchange listing compliance reviews;
3. Review of our live Dual-Router Geo-Compliance architecture (fail-closed HTTP 451 backend gate excluding Mainland China, the US, and sanctioned jurisdictions, plus a 3-checkbox Ed25519-signed user jurisdiction & utility attestation already live on mydeepclone.com).

Key project materials (Devnet testnet only; zero Mainnet deployment or public sale has occurred):
- Live product: https://mydeepclone.com
- Public GitHub repo & Rust smart contract: https://github.com/mark-agi/deepclone-solana
- Bilingual Whitepaper: https://github.com/mark-agi/deepclone-solana/blob/main/docs/WHITEPAPER_ZH_EN.md
- Compliance summary: fixed 21,000,000 hard cap, Mint & Freeze revoked, 50% 4-year BTC halving on-chain lock, strict consumptive software utility (50% off USDC AI compute rates + membership-free clone access), zero equity/profit-sharing, non-custodial.

Could you please share:
1. Whether your practice takes on utility token structuring & legal opinion mandates of this scope;
2. Estimated timeline and fee structure (entity setup + legal opinion + ToS/geo-gate review);
3. Availability for a brief 20-minute scoping call this week.

Best regards,
Mark (Lei Aohua)
Founder, MyDeepClone
Web: https://mydeepclone.com
GitHub: https://github.com/mark-agi/deepclone-solana
X: https://x.com/leiaohua
Email: leiaohua20080828@gmail.com
```

---

## 7. Copy-Paste Outreach Message — Chinese (新加坡 / 开曼 / 香港 Web3 华人律所团队)

**邮件主题**：`【Web3 合规与法律意见书咨询】MyDeepClone ($DCLONE) Solana 实用型代币主网上线架构与 Legal Opinion`

```text
[律所/律师] 您好：

我是 MyDeepClone（https://mydeepclone.com）创始人 Mark（雷傲华）。我们的产品是一个已上线运行的 AI 克隆体与多模型算力平台（已上线 20+ 公开名人克隆体，接入 Claude / GPT / Gemini 推理）。

目前我们已在 Solana Devnet 测试网开源发布了 MyDeepClone Protocol ($DCLONE) v1.0.0，现计划在完成安全审计与海外法律合规审查后再正式启动主网（目前尚未进行任何主网发行或公开发售）。希望向贵所咨询以下服务排期与报价：

1. **海外发币主体架构设计**：开曼基金会（Cayman Foundation）/ BVI / 新加坡主体的对比建议，实现协议发行主体与软件运营主体的合规隔离；
2. **正式签署的法律意见书（Legal Opinion）**：针对 `$DCLONE` 实用型代币（Utility Token / 非证券属性）出具可用于主网上线及后续合规 CEX（如 OKX / Bybit / Gate / Bitget）上币审核的正式法律意见书；
3. **网站双路由地理屏蔽与用户协议审阅**：我们已在 `mydeepclone.com` 实装双路由地理门控（中国大陆、美国及受制裁地区默认 100% 隐藏钱包入口，后端默认 fail-closed 返回 HTTP 451；仅对新加坡、瑞士、阿联酋等合规地区开放，且绑定钱包前需勾选 3 项合规声明并完成 Solana 链上签名），希望由律所审定最终文案与条款。

项目公开资料（均为 Devnet 测试网版本）：
- 官网：https://mydeepclone.com
- 开源仓库与合约：https://github.com/mark-agi/deepclone-solana
- 中英文白皮书：https://github.com/mark-agi/deepclone-solana/blob/main/docs/WHITEPAPER_ZH_EN.md
- 核心定位：纯软件实用型消耗代币（在合规区使用 `$DCLONE` 享官方 USDC 算力价永久 5 折 + 免会员直聊克隆体），2,100 万固定上限、永久放弃增发与冻结权、50% 链上 4 年减半锁仓，无股权、无分红、无收益承诺、非托管。

烦请告知：
1. 预计出具法律意见书与架构落地的周期及费用范围；
2. 本周方便安排 20 分钟语音/视频沟通的时间。

谢谢！

Mark（雷傲华）
Founder, MyDeepClone
邮箱：leiaohua20080828@gmail.com
X：https://x.com/leiaohua
```
