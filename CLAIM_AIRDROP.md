# Claim Early Devnet `$DCLONE` Experience Pack (Opt-In Self-Serve)
# 早期体验者自助领取 Devnet `$DCLONE`（克制开放 · 自愿领取）

<p align="center">
  <img src="./assets/mydeepclone-logo-1024.png" width="110" height="110" alt="MyDeepClone ($DCLONE)" />
</p>

> **Official Website**: https://mydeepclone.com  
> **Live Interactive Workbench**: https://mark-agi.github.io/deepclone-solana/  
> **Network**: **Solana Devnet** (Zero-value public engineering preview — test permanent 50% off utility & live on-chain burn mechanics without spending real money!)

---

## Policy · 发放原则

- **No Unsolicited Airdrops（绝不乱空投）**: We never spam random wallets. Only friends, early builders, and compliant-region users who voluntarily opt in receive a small trial pack.
- **Controlled Small Quota（克制小额体验）**: Default early Devnet trial allocation is **`50 $DCLONE`** per verified address (enough to preview the live Solana Devnet Workbench, wallet binding, and AI clone utility flow).
- **Compliance Boundary（合规声明）**: Available exclusively to users outside Mainland China, restricted US states, and sanctioned jurisdictions. Devnet tokens carry zero monetary value.

---

## How to Claim in 30 Seconds · 30 秒自助领取步骤

1. **Prepare a Solana Wallet**: Install [Phantom](https://phantom.app/) or [Solflare](https://solflare.com/) (or use a hardware wallet public address — **NEVER share your seed phrase or private key!**).
2. **Submit a Self-Serve Claim Issue**:
   - 👉 **[Click here to open a Claim Request on GitHub](https://github.com/mark-agi/deepclone-solana/issues/new?template=claim-devnet-dclone.md&title=%5BClaim%5D+Devnet+%24DCLONE+Trial)**
   - Paste your public Solana address (e.g. `3YPE...HUQP`) and confirm the compliance checkboxes.
3. **Receive Transparent Solscan Proof**:
   - Once verified, we dispatch your trial pack via `npm run airdrop:friends` and reply directly in your Issue thread with the live **Solscan Devnet transaction link**.
4. **Verify Live On-Chain**:
   - Open the **[Live Devnet Workbench](https://mark-agi.github.io/deepclone-solana/)** or inspect the immutable branded token directly on **[Solscan Devnet](https://solscan.io/token/CaHDTtdH9Anphq7qPu6B7uF66pTGJnx1wPuMzFSFmLd2?cluster=devnet)**.

---

## Maintainer Dispatch Command (For Founder Mark)

```bash
cd deepclone-solana
# Dry-run check first
npm run airdrop:friends -- --to <FRIEND_SOLANA_PUBKEY> --amount 50 --dry-run
# Dispatch on-chain and print Solscan receipt
npm run airdrop:friends -- --to <FRIEND_SOLANA_PUBKEY> --amount 50
```
