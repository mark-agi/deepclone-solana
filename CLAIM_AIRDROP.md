# Claim Wave-1 Devnet `$DCLONE` Experience Pack (`0.05%` Pool · `50` Conversations / User)
# 首轮 GitHub 小额体验池自助领取（总量 `0.05%` = `10,500 $DCLONE` · 每人 `50` 次对话额度）

<p align="center">
  <img src="./assets/mydeepclone-logo-1024.png" width="110" height="110" alt="MyDeepClone ($DCLONE)" />
</p>

> **Official Platform**: https://mydeepclone.com  
> **Live Interactive Workbench**: https://mark-agi.github.io/deepclone-solana/  
> **Live Devnet Program (v1.4 Satoshi Asymptotic Tail)**: [`FjDJW2xvZXZik5hqu4YN6sXeY91XNWCXXF1q3mfPx273`](https://solscan.io/account/FjDJW2xvZXZik5hqu4YN6sXeY91XNWCXXF1q3mfPx273?cluster=devnet)  
> **Network**: **Solana Devnet** (Zero-value public release preview)

---

## Wave-1 Controlled Release Policy · 首轮克制开放规则

- **Wave-1 Hard Cap (`0.05%` of Total Supply)**: Strictly capped at **`10,500 $DCLONE`** (`0.05%` of the `21,000,000` hard cap) — tiny, disciplined, and fully transparent.
- **Per-Tester Quota (`≈ 50 AI Conversations`)**: Each verified opt-in address receives **`1.00 $DCLONE` (`100,000,000 cSat`)**, sized specifically for **~50 multi-model AI Clone conversations** (Claude / GPT / Gemini at permanent 50% off, bypassing the monthly membership wall after the 3 free `GPT-6.2 Sol` turns!).
- **Zero Spam / Strictly Opt-In（绝不乱空投）**: We never send unsolicited tokens to random wallets. Only friends and compliant-region early testers who voluntarily submit a request receive a trial pack.
- **Compliance Boundary（合规声明）**: Available exclusively outside Mainland China, restricted US states, and internationally sanctioned jurisdictions. Devnet tokens carry zero monetary value.

---

## How to Claim in 30 Seconds · 30 秒自助领取步骤

1. **Prepare a Solana Wallet**: Install [Phantom](https://phantom.app/) or [Solflare](https://solflare.com/) (or use a hardware wallet public address — **NEVER share your seed phrase or private key!**).
2. **Submit a Self-Serve Claim Issue**:
   - 👉 **[Click here to open a Wave-1 Claim Request on GitHub](https://github.com/mark-agi/deepclone-solana/issues/new?template=claim-devnet-dclone.md&title=%5BWave-1+Claim%5D+1+%24DCLONE+%2850+Chats%29+-+)**
   - Paste your public Solana address and check all 3 opt-in compliance affirmations.
3. **Receive Transparent Solscan Proof**:
   - Once verified, we dispatch **`1 $DCLONE` (`100,000,000 cSat` ≈ 50 conversations)** via `npm run airdrop:friends` (hard-capped at `10,500 $DCLONE` total) and reply directly in your Issue thread with the live **Solscan Devnet TX link**.
4. **Verify Live On-Chain**:
   - Open the **[Live Devnet Workbench](https://mark-agi.github.io/deepclone-solana/)** or inspect the immutable branded token on **[Solscan Devnet](https://solscan.io/token/CaHDTtdH9Anphq7qPu6B7uF66pTGJnx1wPuMzFSFmLd2?cluster=devnet)**.

---

## Maintainer Dispatch Command (Hard-Capped at `0.05%` = `10,500 $DCLONE`)

```bash
cd deepclone-solana
# Dry-run check first (defaults to 1 $DCLONE ≈ 50 conversations, checks 10,500 Wave-1 hard cap)
npm run airdrop:friends -- --to <FRIEND_SOLANA_PUBKEY> --dry-run
# Dispatch on-chain and print Solscan receipt
npm run airdrop:friends -- --to <FRIEND_SOLANA_PUBKEY>
```
