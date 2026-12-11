# MyDeepClone Protocol (`$DCLONE`) — External Smart Contract Security Audit RFQ Package

> **Document Purpose**: Ready-to-send Request for Quote (RFQ) and technical scoping dossier for Tier-1 Solana smart contract security audit firms prior to Solana Mainnet-Beta deployment.  
> **Status**: Devnet v1.0.0 live & frozen for external review — **NO Mainnet deployment until external audit passes with zero Critical/High open findings.**

---

## 1. Executive Project Snapshot (Pre-Filled Scope Sheet)

| Field | Value |
|---|---|
| **Protocol / Brand** | MyDeepClone Protocol (`$DCLONE`) — `https://mydeepclone.com` |
| **Founder / Point of Contact** | Mark (Lei Aohua / 雷傲华) — `leiaohua20080828@gmail.com` · X: `@leiaohua` |
| **Public Repository** | `https://github.com/mark-agi/deepclone-solana` |
| **Target Audit Tag / Commit** | Release `v1.0.0` (base commit `62e6ad3` — pin final commit hash upon engagement) |
| **Chain & Runtime** | Solana (Native Rust `solana-program` 2.x, **no Anchor**, SBPF v3, SIMD-0500 compliant) |
| **Total Audited Rust LoC** | **2,653 lines** across 6 Rust source files (compact, dependency-minimal codebase) |
| **Live Devnet Program ID** | `FjDJW2xvZXZik5hqu4YN6sXeY91XNWCXXF1q3mfPx273` (`194,104` bytes SBPF v3) |
| **Devnet Protocol Mint** | `5bFG2XduYYaAQRcuoHDEq3e97qFuSwgHfJ3v2STsdazQ` (`8` decimals, `21,000,000` cap, `Mint=None`, `Freeze=None`) |
| **Devnet HalvingVault PDA** | `2en15ovCnBUCsi5tKe1iocXmma3oc7whRRjBr6SpQBi4` (`10,500,000 $DCLONE`, 50% BTC 4-yr halving schedule) |
| **Interactive Devnet Workbench** | `https://mark-agi.github.io/deepclone-solana/` |
| **Whitepaper (Bilingual ZH/EN)** | `docs/WHITEPAPER_ZH_EN.md` |
| **Internal 12-Item Self-Audit** | `docs/SECURITY_AUDIT_SELF_REVIEW.md` |
| **Automated Test Status** | `cargo test` (`5/5` Rust unit tests passing) · `npm run test:local` (`8/8` `solana-test-validator` E2E suites passing) |

---

## 2. Exact Rust Source Scope Breakdown

| File | Lines | Primary Responsibility |
|---|---:|---|
| `program/src/processor.rs` | 1,866 | Core instruction handlers: genesis config, compute-burn settlement, milestone auto-burn, Satoshi asymptotic final-10% tail burn, BTC 4-year halving vault release, clone registry & relay routing |
| `program/src/math.rs` | 298 | Pure `u128` checked fixed-point math: `compute_asymptotic_tail_burn`, 15-round `5% → +1%` milestone triggers, BTC 4-year halving epoch math, `1 DCLONE` (`10^8` cSat) eternal seed floor guard |
| `program/src/state.rs` | 208 | Account schemas (`ProtocolState`, `HalvingVault`, `ClonePool`, `UserDiscountPass`), Borsh serialization, versioned state invariants |
| `program/src/instruction.rs` | 203 | Instruction enum & serialization |
| `program/src/error.rs` | 56 | Deterministic custom error codes |
| `program/src/lib.rs` | 22 | Program entrypoint & module exports |
| **Total** | **2,653** | **Self-contained native Solana program** |

---

## 3. Priority Security Invariants for Auditors

We specifically ask the audit team to adversarially stress-test:

1. **Asymptotic Final-10% Tail Arithmetic (`math.rs` & all 4 burn paths in `processor.rs`)**:
   - Formula: when circulating supply `S ≤ S_10%` (`2,100,000 DCLONE`), burn switches smoothly to `Burn_tail = Base × 0.01 × (S / S_10%)²` (100× brake at the 10% threshold, monotonically approaching zero, redirecting `99%+` to compute relay & creator payout loop while protecting the `1 DCLONE` eternal seed floor).
   - Verify zero `u64`/`u128` overflow, zero rounding-to-zero griefing exploits (dust-spam bypass), and zero supply-underflow paths.
2. **15-Round Milestone Auto-Burn (`5% → +1%`) State Machine**:
   - Verify each 5% consumption milestone triggers the +1% auto-burn **at most once**, cannot be front-run/replayed, and halts cleanly upon entering the 10% asymptotic tail era.
3. **50% BTC 4-Year Halving Vault PDA (`HalvingVault`)**:
   - Verify PDA seed derivation, authority/beneficiary verification, clock-skew / slot manipulation resistance, and strict cumulative release ceiling per 4-year halving epoch (`50% / 25% / 12.5% / ...`).
4. **SPL Token Account, Mint & Authority Checks**:
   - Verify every CPI to SPL Token validates exact mint match, token account owner/delegate, PDA signer seeds, and non-reinitializable state accounts (discriminator + `is_initialized` guards).
5. **Two-Layer Governance & Immutability Separation**:
   - Confirm operational pricing-anchor updates (API compute unit mapping) **cannot** alter the `21,000,000` hard cap, revoke/restore mint/freeze authorities, shorten the 4-year halving lock, or bypass the 10% asymptotic tail boundary.

---

## 4. Target Solana Audit Shortlist (Recommended Outreach Order)

> Contact 3–4 firms simultaneously to compare timeline, scope depth, and fixed-fee pricing. Budget bands below are indicative market ranges for a ~2,650 LoC native Rust Solana program; confirm exact quotes directly.

| Firm | Strengths & CEX Recognition | Communication | Typical Turnaround | Official Intake |
|---|---|---|---|---|
| **SlowMist (慢雾)** | Top APAC + global CEX recognition (OKX, Gate, Bitget, HashKey); fluent Chinese & English engineering team | **ZH / EN** | 1–2 weeks | `https://www.slowmist.com/` · `team@slowmist.com` |
| **PeckShield (派盾)** | Deep Rust/Solana + DeFi experience; widely accepted by Tier-1/Tier-2 CEX listing desks | **ZH / EN** | 1–2 weeks | `https://peckshield.com/` · `contact@peckshield.com` |
| **Sec3 (formerly Soteria)** | Pure Solana specialist (builds X-Ray / Prover); very strong native `solana-program` depth | **EN** | 1–2 weeks | `https://www.sec3.dev/` |
| **OtterSec** | Gold-standard Solana Foundation / Jupiter / Wormhole auditor; highest Western institutional prestige | **EN** | 2–4 weeks | `https://osec.io/` |
| **CertiK** | Public Skynet live badge & strong retail trust visibility for token launches | **ZH / EN** | 1–2 weeks | `https://www.certik.com/` |

**Recommended Strategy for Mark**:
- **Primary fast-track quote**: Send to **SlowMist (慢雾)** + **PeckShield (派盾)** + **Sec3** today.
- **Stretch prestige quote**: Send to **OtterSec** in parallel to check earliest queue slot.
- **Target deliverables**: (1) Preliminary Findings Report → (2) Fix Verification Pass → (3) Signed Final Public PDF Audit Report hosted in `mark-agi/deepclone-solana` and linked on `mydeepclone.com`.

---

## 5. Copy-Paste Outreach Email — English (OtterSec / Sec3 / CertiK)

**Subject**: `[Audit RFQ] MyDeepClone Protocol ($DCLONE) — 2,653 LoC Native Rust Solana Program (SBPF v3)`

```text
Hi [OtterSec / Sec3 / CertiK] Team,

I'm Mark (Lei Aohua), founder of MyDeepClone (https://mydeepclone.com), an AI digital-clone platform with 20+ live public personas and Frontier LLM compute routing (Claude / GPT / Gemini).

We are preparing for our Solana Mainnet-Beta launch of the MyDeepClone Protocol ($DCLONE) utility token and would like to request a formal security audit quote and earliest available schedule slot.

Key technical details:
- Public repo (v1.0.0 frozen for review): https://github.com/mark-agi/deepclone-solana
- Architecture: Pure native Rust (`solana-program` 2.x, no Anchor, SBPF v3 / SIMD-0500)
- Scope size: 2,653 total lines of Rust across 6 files (`processor.rs`, `math.rs`, `state.rs`, `instruction.rs`, `error.rs`, `lib.rs`)
- Live Devnet Program ID: FjDJW2xvZXZik5hqu4YN6sXeY91XNWCXXF1q3mfPx273
- Interactive Devnet Workbench: https://mark-agi.github.io/deepclone-solana/
- Internal self-audit & test suite: `docs/SECURITY_AUDIT_SELF_REVIEW.md`, `5/5` Rust unit tests + `8/8` `solana-test-validator` E2E tests passing

Core mechanics in scope:
1. Fixed 21,000,000 cap SPL token (`Mint=None`, `Freeze=None`, 8 decimals / cSat precision)
2. 50% (10,500,000 $DCLONE) on-chain BTC 4-year halving lock vault PDA
3. Usage-driven compute burn with 15-round `5% -> +1%` milestone auto-burn
4. Era 2 Satoshi asymptotic final-10% tail brake (`Burn_tail = Base * 0.01 * (S / S_10%)^2`) redirecting 99%+ to compute relays/creators with a 1 $DCLONE eternal seed floor

Could you share:
1. Estimated audit duration and earliest start window
2. Fixed-fee quote (including 1 remediation re-check and public final PDF report)
3. Any additional onboarding information needed from our team

Best regards,
Mark (Lei Aohua)
Founder, MyDeepClone
Web: https://mydeepclone.com
GitHub: https://github.com/mark-agi/deepclone-solana
X: https://x.com/leiaohua
Email: leiaohua20080828@gmail.com
```

---

## 6. Copy-Paste Outreach Message — Chinese (慢雾 SlowMist / 派盾 PeckShield)

**邮件主题**：`【Solana 合约审计询价】MyDeepClone Protocol ($DCLONE) 原生 Rust 协议（2,653 行 / Devnet v1.0.0）`

```text
[慢雾 / 派盾] 团队老师您好：

我是 MyDeepClone（https://mydeepclone.com）创始人 Mark（雷傲华）。我们正在推进 Solana 链上算力实用型协议 MyDeepClone Protocol ($DCLONE) 的主网上线准备，希望预约贵司进行外部智能合约安全审计，烦请评估排期与报价。

项目与代码范围概览：
- 开源代码仓库（v1.0.0）：https://github.com/mark-agi/deepclone-solana
- 合约技术栈：纯原生 Rust（`solana-program` 2.x，无 Anchor 框架，SBPF v3 / SIMD-0500）
- 代码规模：共 6 个 Rust 文件，合计 **2,653 行**（核心逻辑集中在 `processor.rs` 1,866 行与 `math.rs` 298 行）
- Devnet 实盘合约：`FjDJW2xvZXZik5hqu4YN6sXeY91XNWCXXF1q3mfPx273`
- 线上交互台与双语白皮书：https://mark-agi.github.io/deepclone-solana/ · `docs/WHITEPAPER_ZH_EN.md`
- 已有自检与测试：`docs/SECURITY_AUDIT_SELF_REVIEW.md`（12 项自查）、Rust 单元测试 5/5 通过、本地 `solana-test-validator` 全链路集成测试 8/8 通过

核心待审计机制：
1. 2,100 万枚固定上限（8 位精度 cSat，主网发行即永久注销 Mint 与 Freeze 权限）
2. 50%（1,050 万枚）链上比特币式 4 年减半锁仓 PDA 金库（`HalvingVault`）
3. 真实 AI 对话算力消耗销毁 + 15 轮「每烧 5% 自动额外销毁 1%」里程碑状态机
4. 最后 10% 存量中本聪式渐近衰减尾翼（`Burn_tail = Base × 0.01 × (S / S_10%)²`），防烧穿永续保留 1 枚种子且 99%+ 自动回流中转算力节点与创作者

希望了解：
1. 预计审计周期与最早可排期时间
2. 含一轮修复复测（Fix Review）及可公开发布的正式中英文 PDF 审计报告的总报价
3. 签约前还需要我们补充哪些技术文档或测试脚本

期待回复，感谢支持！

Mark（雷傲华）
Founder, MyDeepClone
官网：https://mydeepclone.com
GitHub：https://github.com/mark-agi/deepclone-solana
X：https://x.com/leiaohua
邮箱：leiaohua20080828@gmail.com
```
