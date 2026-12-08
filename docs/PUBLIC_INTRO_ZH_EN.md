# DeepClone Protocol (`$DCLONE`) — 对外公开介绍 / Public Overview

> **中英双语对外发布稿**（可直接用于官网、GitHub README、X / Twitter 官宣串推与社区介绍）

---

## 中文版 · 对外核心介绍

### 什么是 DeepClone Protocol（`$DCLONE`）？

**DeepClone Protocol** 是为 **MyDeepClone（深度克隆）** 及 **Cosmic 算力与开源 AI 生态** 打造的比特币级稀缺功能通证协议，部署在 **Solana** 区块链上。

我们相信 AI 克隆体与算力网络不该依赖可随意增发的积分，而应建立在一套**规则写死在链上、全球透明可验、越用越稀缺**的硬通货机制之上。

### 为什么用户愿意持有并使用 `$DCLONE`？

1. **一句话极简实用：用 `$DCLONE` 支付享 5 折**
   - 在 MyDeepClone 上调用 AI 克隆体深度对话、专属音色与 API，常规 USDC 计价为原价 `100%`；
   - 绑定你的 Solana 钱包并使用 `$DCLONE` 支付，**直接按 USDC 原价的 5 折（立省 50%）结算**。
   - 不绑钱包依然可以正常使用官网，零门槛、零强制。
2. **比特币级稀缺铁律（全部由链上智能合约强制锁死，无人可篡改）**
   - **绝对硬顶 `21,000,000 $DCLONE`**（8 位小数，100% 致敬 BTC 聪精度）。
   - **链上永久销毁铸币权与冻结权**：`Mint Authority = None`、`Freeze Authority = None`，数学上永远不可能多印哪怕 `0.00000001` 枚，也永远不可能冻结任何持币者资产。
   - **50% 参照比特币 4 年减半链上锁仓**：创世 `10,500,000 $DCLONE` 永久锁入无私钥链上智能合约金库（`HalvingVault PDA`），严格按照 4 年减半曲线释放（首 4 年 50% → 次 4 年 25% → 再 4 年 12.5%…），连创始团队也无法提前解锁 1 聪。
   - **创建 AI 模型消耗减半，永不锁光**：每在链上发布 1 个独立 AI 克隆体币（100 万固定硬顶、原子撤销增发权），需按 BTC 减半门槛投入 `$DCLONE`（80% 永久锁入该克隆体流动性底池 + 20% 链上永久销毁）；每满 `1,000` 个模型门槛减半，无穷多模型总消耗上限数学锁定 `< 9.53%`，永不耗尽流通盘。
   - **调用模型双币销毁，但带 10% 防烧光地板**：每次用 `$DCLONE` 调用模型，链上自动执行 **70% 分润创作者 + 20% 回购销毁该克隆体币 + 10% 永久销毁 `$DCLONE`**；双币均设 `10%` 不可销毁底线（`$DCLONE` 地板 `2,100,000` 枚），永远不会烧空导致系统停摆。

### 30 秒新手绑钱包指南
1. 安装 **Phantom** 或 **Solflare** 浏览器/手机钱包（请手写抄好助记词，切勿发给任何人）；
2. 在 MyDeepClone 顶部点击 **「连接钱包 · 5 折」**；
3. 确认一次 **0 Gas 免费归属签名**（不转账、不扣费），即可查看余额并在使用模型时享 USDC 原价 5 折。

---

## English Version · Public Overview & X Thread

### Introducing DeepClone Protocol (`$DCLONE`) on Solana

**DeepClone Protocol (`$DCLONE`)** brings **Bitcoin-grade monetary discipline** to **MyDeepClone** AI Personas, Cosmic Compute/API, and our open-source AI ecosystem.

#### Core Utility — Radically Simple
- **50% Off AI Models with `$DCLONE`**: Standard MyDeepClone access works seamlessly with regular payments/USDC. Connect your Solana wallet and pay with `$DCLONE` to unlock **50% off standard USDC rates** across AI clone chats, voice synthesis, and API calls.
- **Per-Clone Hard-Capped Tokens**: Every public AI clone can launch its own fixed-supply `1,000,000` token (Mint Authority atomically revoked to `None`), backed by locked `$DCLONE` liquidity.

#### Bitcoin-Grade Scarcity — Verified On-Chain, Not Promised
- **21,000,000 Hard Cap** (`8` decimals, BTC satoshi precision).
- **Zero Admin Backdoors**: `Mint Authority = None` and `Freeze Authority = None` enforced directly by `InitializeProtocol` on-chain.
- **50% Locked in a Private-Keyless BTC 4-Year Halving Vault**: `10,500,000 $DCLONE` locked in an immutable Solana PDA vault releasing along Bitcoin's exact 4-year halving curve (`50% → 25% → 12.5% → ...`).
- **Halving Model-Creation Cost (Anti-Exhaustion)**: Launching a clone locks `80%` + burns `20%` of the current halving cost (halving every `1,000` clones). Infinite geometric convergence caps total creation usage strictly under `9.53%` of supply.
- **Usage-Driven Dual Burn with 10% Supply Floor**: Every model usage call routes `70%` to the clone creator, `20%` to clone-token buyback & burn, and `10%` to `$DCLONE` burn—strictly guarded by a `10%` unburnable supply floor (`2,100,000 $DCLONE`) so supply can never burn to zero.

#### X / Twitter Launch Thread (Ready to Copy)
1. **1/4** Introducing `$DCLONE` — Bitcoin-grade hard scarcity meets real AI Clone utility on @solana. 21,000,000 hard cap. 8 decimals. `Mint Authority = None`. `Freeze Authority = None`. Use `$DCLONE` on MyDeepClone for **50% off** standard USDC AI model rates.
2. **2/4** Zero trust required — verify everything on-chain: 50% (`10.5M $DCLONE`) is locked in a private-keyless **BTC 4-Year Halving Vault PDA**. Nobody — not even the founder — can unlock a single satoshi early.
3. **3/4** Every AI Clone model launched consumes `$DCLONE` (80% permanently locked in pool + 20% burned) on a **BTC halving curve** (every 1,000 clones) so supply can never drain. Every AI model usage splits **70% creator / 20% clone buyback-burn / 10% `$DCLONE` burn** with a hard **10% supply floor**.
4. **4/4** Connect Phantom in 30 seconds on MyDeepClone (0-gas ownership verification), check live Solscan proofs, and start building your digital clone.

---

## Live Public Solana Devnet Verified Addresses (Solscan Proofs)

- **Network**: Solana Devnet (`https://api.devnet.solana.com`)
- **Program ID (`deepclone_factory`)**: [`FjDJW2xvZXZik5hqu4YN6sXeY91XNWCXXF1q3mfPx273`](https://solscan.io/account/FjDJW2xvZXZik5hqu4YN6sXeY91XNWCXXF1q3mfPx273?cluster=devnet)
- **`$DCLONE` Master Mint CA (21M Hard Cap · Mint/Freeze REVOKED)**: [`5bFG2XduYYaAQRcuoHDEq3e97qFuSwgHfJ3v2STsdazQ`](https://solscan.io/account/5bFG2XduYYaAQRcuoHDEq3e97qFuSwgHfJ3v2STsdazQ?cluster=devnet)
- **BTC 4-Year Halving Lock Vault PDA (`10,500,000 $DCLONE` / 50%)**: [`2en15ovCnBUCsi5tKe1iocXmma3oc7whRRjBr6SpQBi4`](https://solscan.io/account/2en15ovCnBUCsi5tKe1iocXmma3oc7whRRjBr6SpQBi4?cluster=devnet)
- **Genesis Treasury Address (`9,497,987.49 $DCLONE` — Hardware Wallet Sweep Ready)**: [`4yhhK1vjkQKmKNuUMKMZo3ZaKZtd97wBSgYEXYLNnbZY`](https://solscan.io/account/4yhhK1vjkQKmKNuUMKMZo3ZaKZtd97wBSgYEXYLNnbZY?cluster=devnet)
- **Protocol State PDA**: [`mo8st6ZAwfDhUqLpnrStzKAHGudiDZ3BSTKXHaHAQqM`](https://solscan.io/account/mo8st6ZAwfDhUqLpnrStzKAHGudiDZ3BSTKXHaHAQqM?cluster=devnet)
- **USDC ↔ `$DCLONE` Pool PDA**: [`5eVPPpmHqZWD7kfeiq2iwA4Ct1c6vf5bZeQWLaLAvwYJ`](https://solscan.io/account/5eVPPpmHqZWD7kfeiq2iwA4Ct1c6vf5bZeQWLaLAvwYJ?cluster=devnet)
- **Flagship Clone `$ATLAS` Mint (1M Hard Cap · Mint REVOKED)**: [`k73NUUoPGvSGbwpfzPJBt7mHbE3LMwPxbQhURQPei71`](https://solscan.io/account/k73NUUoPGvSGbwpfzPJBt7mHbE3LMwPxbQhURQPei71?cluster=devnet)
- **Flagship Clone `$MARKAI` Mint (1M Hard Cap · Mint REVOKED)**: [`CoyoFajGZJdwktW7bUCx9d3F1sfCZP9Z65HLyJdWb8U8`](https://solscan.io/account/CoyoFajGZJdwktW7bUCx9d3F1sfCZP9Z65HLyJdWb8U8?cluster=devnet)
