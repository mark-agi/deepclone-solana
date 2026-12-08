import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Connection, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import {
  Flame,
  Lock,
  ShieldCheck,
  Sparkles,
  RefreshCw,
  Wallet,
  ExternalLink,
  Cpu,
  ArrowRightLeft,
  CheckCircle2,
  Coins,
} from "lucide-react";
import {
  DCLONE_DECIMALS,
  DCLONE_GENESIS_SUPPLY,
  DCLONE_UNIT,
  USDC_DECIMALS,
  buildBuyCloneTokenIx,
  buildClaimCreatorFeesIx,
  buildCreateCloneTokenIx,
  buildPayForUsageIx,
  buildSellCloneTokenIx,
  buildSwapDcloneForStableIx,
  buildSwapStableForDcloneIx,
  computeCreationCost,
  formatUnits,
  hashCloneId,
  parseUnits,
  quoteBuyClone,
  quoteSellClone,
  quoteStableToDclone,
  safeBurnAmount,
  splitBps,
} from "@sdk/index";
import {
  type ActiveSigner,
  DEPLOYMENT,
  type LiveCloneItem,
  type LiveProtocolSnapshot,
  type WalletBalances,
  detectInjectedWallet,
  ensureAtaIx,
  fetchLiveProtocolSnapshot,
  fetchWalletBalances,
  getOrCreateBurnerWallet,
  sendSignedTx,
  shortAddr,
  solscanAccountUrl,
  solscanTxUrl,
} from "./lib/solana";

type TabKey = "market" | "launch" | "swap" | "whitepaper";

export default function App() {
  const [rpcUrl] = useState(DEPLOYMENT.rpcUrl);
  const conn = useMemo(() => new Connection(rpcUrl, "confirmed"), [rpcUrl]);

  const [snapshot, setSnapshot] = useState<LiveProtocolSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "error"; text: string; tx?: string } | null>(
    null
  );

  const [signer, setSigner] = useState<ActiveSigner | null>(null);
  const [balances, setBalances] = useState<WalletBalances | null>(null);
  const [busy, setBusy] = useState(false);

  const [tab, setTab] = useState<TabKey>("market");
  const [selectedMint, setSelectedMint] = useState<string>("");

  // Trade & Usage form states
  const [payAsset, setPayAsset] = useState<"USDC" | "DCLONE">("USDC");
  const [buyAmount, setBuyAmount] = useState("25");
  const [sellAmount, setSellAmount] = useState("1000");
  const [usageAmount, setUsageAmount] = useState("20");
  const [usageAsset, setUsageAsset] = useState<"DCLONE" | "USDC">("DCLONE");

  // Launchpad form states
  const [newCloneId, setNewCloneId] = useState("joey-voice-ai-03");
  const [newCloneName, setNewCloneName] = useState("Joey Voice Clone");
  const [newCloneSymbol, setNewCloneSymbol] = useState("JOEY");
  const [newCloneThreshold, setNewCloneThreshold] = useState("500");

  // USDC <-> DCLONE swap form
  const [swapDir, setSwapDir] = useState<"USDC_TO_DCLONE" | "DCLONE_TO_USDC">("USDC_TO_DCLONE");
  const [swapAmount, setSwapAmount] = useState("100");

  const refresh = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchLiveProtocolSnapshot(conn);
      setSnapshot(data);
      if (data.clones.length > 0 && !selectedMint) {
        setSelectedMint(data.clones[0].pool.cloneMint.toBase58());
      }
      if (signer) {
        const b = await fetchWalletBalances(conn, signer.pubkey, data.clones);
        setBalances(b);
      }
    } catch (e: any) {
      setErrorMsg(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  }, [conn, selectedMint, signer]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (signer && snapshot) {
      fetchWalletBalances(conn, signer.pubkey, snapshot.clones)
        .then(setBalances)
        .catch(() => {});
    }
  }, [signer, snapshot, conn]);

  const selectedClone: LiveCloneItem | null = useMemo(() => {
    if (!snapshot || snapshot.clones.length === 0) return null;
    return (
      snapshot.clones.find((c) => c.pool.cloneMint.toBase58() === selectedMint) ||
      snapshot.clones[0]
    );
  }, [snapshot, selectedMint]);

  const connectPhantom = async () => {
    const found = detectInjectedWallet();
    if (!found) {
      setToast({
        kind: "error",
        text: "未检测到 Phantom / Solflare 浏览器插件，可先点击右侧「Devnet 临时测试钱包」直接体验链上交互！",
      });
      return;
    }
    try {
      const resp = await found.provider.connect();
      setSigner({
        kind: "injected",
        label: found.label,
        pubkey: new PublicKey(resp.publicKey.toBase58()),
        provider: found.provider,
      });
      setToast({ kind: "ok", text: `已连接 ${found.label}（请确认钱包已切换到 Solana Devnet）` });
    } catch (e: any) {
      setToast({ kind: "error", text: e?.message || "连接钱包失败" });
    }
  };

  const connectBurner = () => {
    const s = getOrCreateBurnerWallet();
    setSigner(s);
    setToast({
      kind: "ok",
      text: `已启用浏览器 Devnet 临时测试钱包 ${shortAddr(s.pubkey.toBase58())}`,
    });
  };

  const requestTestFaucet = async () => {
    if (!signer) return;
    setBusy(true);
    try {
      if (DEPLOYMENT.localFaucetUrl) {
        const res = await fetch(DEPLOYMENT.localFaucetUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ wallet: signer.pubkey.toBase58() }),
        });
        const json = (await res.json()) as { ok: boolean; signature?: string; error?: string };
        if (!json.ok) throw new Error(json.error || "Faucet failed");
        setToast({
          kind: "ok",
          text: "已领取本地测试包：5 SOL + 2,000 USDC + 5,000 $DCLONE！现在可以直接买卖、消耗销毁和发新克隆体币！",
          tx: json.signature,
        });
        await refresh();
      } else {
        const sig = await conn.requestAirdrop(signer.pubkey, 1 * LAMPORTS_PER_SOL);
        await conn.confirmTransaction(sig, "confirmed");
        setToast({ kind: "ok", text: "已领取 1 Devnet SOL 测试 Gas！", tx: sig });
        await refresh();
      }
    } catch (e: any) {
      setToast({
        kind: "error",
        text: `测试币领取失败：${e?.message || ""}`,
      });
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (label: string, fn: () => Promise<string>) => {
    if (!signer) {
      setToast({ kind: "error", text: "请先在右上角连接 Phantom 钱包或启用 Devnet 测试钱包" });
      return;
    }
    setBusy(true);
    try {
      const sig = await fn();
      setToast({
        kind: "ok",
        text: `${label} 已在 Solana ${DEPLOYMENT.network === "localnet" ? "Localnet" : "Devnet"} 上链确认！`,
        tx: sig,
      });
      await refresh();
    } catch (e: any) {
      setToast({ kind: "error", text: `${label} 失败：${e?.message || String(e)}` });
    } finally {
      setBusy(false);
    }
  };

  const halvingInfo = useMemo(() => {
    if (!snapshot) return null;
    const { epoch, cost, clonesUntilNextHalving } = computeCreationCost(
      snapshot.protocol.initialCreateCost,
      snapshot.protocol.halvingInterval,
      snapshot.protocol.totalClones
    );
    const reqBurn = splitBps(cost, snapshot.protocol.createBurnBps);
    const { actualBurn } = safeBurnAmount(
      snapshot.dcloneLiveSupply,
      reqBurn,
      snapshot.protocol.dcloneMinSupplyFloor
    );
    const lockAmt = cost - actualBurn;
    const maxTheoreticalLock =
      2n * snapshot.protocol.halvingInterval * snapshot.protocol.initialCreateCost;
    return { epoch, cost, actualBurn, lockAmt, clonesUntilNextHalving, maxTheoreticalLock };
  }, [snapshot]);

  const dcloneBurnedTotal = snapshot ? DCLONE_GENESIS_SUPPLY - snapshot.dcloneLiveSupply : 0n;
  const floorPct = snapshot
    ? Number((snapshot.protocol.dcloneMinSupplyFloor * 10_000n) / DCLONE_GENESIS_SUPPLY) / 100
    : 10;
  const burnedPct = snapshot
    ? Number((dcloneBurnedTotal * 10_000n) / DCLONE_GENESIS_SUPPLY) / 100
    : 0;
  const circAboveFloorPct = Math.max(0, 100 - floorPct - burnedPct);

  const dcloneUsdPrice = useMemo(() => {
    if (!snapshot || snapshot.stableDcloneReserve === 0n) return 0;
    const usdcNum = Number(snapshot.stableUsdcReserve) / 10 ** USDC_DECIMALS;
    const dcloneNum = Number(snapshot.stableDcloneReserve) / 10 ** DCLONE_DECIMALS;
    return usdcNum / dcloneNum;
  }, [snapshot]);

  const handleBuyClone = () =>
    runAction(`买入 $${selectedClone?.pool.symbol}`, async () => {
      if (!signer || !snapshot || !selectedClone) throw new Error("缺少链上状态");
      const programId = new PublicKey(DEPLOYMENT.programId);
      const dcloneMint = new PublicKey(DEPLOYMENT.dcloneMint);
      const usdcMint = new PublicKey(DEPLOYMENT.usdcMint);
      const dcloneAta = ensureAtaIx(signer.pubkey, signer.pubkey, dcloneMint);
      const cloneAta = ensureAtaIx(signer.pubkey, signer.pubkey, selectedClone.pool.cloneMint);
      const ixs = [dcloneAta.ix, cloneAta.ix];

      if (payAsset === "USDC") {
        const amountUsdc = parseUnits(buyAmount, USDC_DECIMALS);
        const usdcAta = ensureAtaIx(signer.pubkey, signer.pubkey, usdcMint);
        const quotedDclone = quoteStableToDclone(
          amountUsdc,
          snapshot.stableUsdcReserve,
          snapshot.stableDcloneReserve,
          snapshot.stablePool?.feeBps ?? 30
        );
        const minDclone = (quotedDclone * 98n) / 100n;
        const quotedClone = quoteBuyClone(
          minDclone,
          selectedClone.dcloneReserve,
          selectedClone.cloneReserve,
          snapshot.protocol.tradeFeeBps
        );
        ixs.push(
          buildSwapStableForDcloneIx({
            programId,
            user: signer.pubkey,
            dcloneMint,
            stableMint: usdcMint,
            userStableAta: usdcAta.ata,
            userDcloneAta: dcloneAta.ata,
            amountInStable: amountUsdc,
            minOutDclone: minDclone,
          }),
          buildBuyCloneTokenIx({
            programId,
            buyer: signer.pubkey,
            dcloneMint,
            cloneIdHash: selectedClone.pool.cloneIdHash,
            buyerDcloneAta: dcloneAta.ata,
            buyerCloneAta: cloneAta.ata,
            amountInDclone: minDclone,
            minOutClone: (quotedClone.cloneOut * 98n) / 100n,
          })
        );
      } else {
        const amountDclone = parseUnits(buyAmount, DCLONE_DECIMALS);
        const quotedClone = quoteBuyClone(
          amountDclone,
          selectedClone.dcloneReserve,
          selectedClone.cloneReserve,
          snapshot.protocol.tradeFeeBps
        );
        ixs.push(
          buildBuyCloneTokenIx({
            programId,
            buyer: signer.pubkey,
            dcloneMint,
            cloneIdHash: selectedClone.pool.cloneIdHash,
            buyerDcloneAta: dcloneAta.ata,
            buyerCloneAta: cloneAta.ata,
            amountInDclone: amountDclone,
            minOutClone: (quotedClone.cloneOut * 98n) / 100n,
          })
        );
      }
      return sendSignedTx(conn, signer, ixs);
    });

  const handleSellClone = () =>
    runAction(`卖出 $${selectedClone?.pool.symbol}`, async () => {
      if (!signer || !snapshot || !selectedClone) throw new Error("缺少链上状态");
      const programId = new PublicKey(DEPLOYMENT.programId);
      const dcloneMint = new PublicKey(DEPLOYMENT.dcloneMint);
      const dcloneAta = ensureAtaIx(signer.pubkey, signer.pubkey, dcloneMint);
      const cloneAta = ensureAtaIx(signer.pubkey, signer.pubkey, selectedClone.pool.cloneMint);
      const qty = parseUnits(sellAmount, DCLONE_DECIMALS);
      const q = quoteSellClone(
        qty,
        selectedClone.cloneReserve,
        selectedClone.dcloneReserve,
        snapshot.protocol.tradeFeeBps
      );
      return sendSignedTx(conn, signer, [
        dcloneAta.ix,
        buildSellCloneTokenIx({
          programId,
          seller: signer.pubkey,
          dcloneMint,
          cloneIdHash: selectedClone.pool.cloneIdHash,
          sellerCloneAta: cloneAta.ata,
          sellerDcloneAta: dcloneAta.ata,
          amountInClone: qty,
          minOutDclone: (q.netDcloneOut * 98n) / 100n,
        }),
      ]);
    });

  const handlePayUsage = () =>
    runAction(`AI 模型调用消费（双币通缩销毁）`, async () => {
      if (!signer || !snapshot || !selectedClone) throw new Error("缺少链上状态");
      const programId = new PublicKey(DEPLOYMENT.programId);
      const dcloneMint = new PublicKey(DEPLOYMENT.dcloneMint);
      const usdcMint = new PublicKey(DEPLOYMENT.usdcMint);
      const dcloneAta = ensureAtaIx(signer.pubkey, signer.pubkey, dcloneMint);
      const ixs = [dcloneAta.ix];
      let dcloneToSpend: bigint;

      if (usageAsset === "USDC") {
        const usdcIn = parseUnits(usageAmount, USDC_DECIMALS);
        const usdcAta = ensureAtaIx(signer.pubkey, signer.pubkey, usdcMint);
        const q = quoteStableToDclone(
          usdcIn,
          snapshot.stableUsdcReserve,
          snapshot.stableDcloneReserve,
          snapshot.stablePool?.feeBps ?? 30
        );
        dcloneToSpend = (q * 99n) / 100n;
        ixs.push(
          buildSwapStableForDcloneIx({
            programId,
            user: signer.pubkey,
            dcloneMint,
            stableMint: usdcMint,
            userStableAta: usdcAta.ata,
            userDcloneAta: dcloneAta.ata,
            amountInStable: usdcIn,
            minOutDclone: dcloneToSpend,
          })
        );
      } else {
        dcloneToSpend = parseUnits(usageAmount, DCLONE_DECIMALS);
      }

      ixs.push(
        buildPayForUsageIx({
          programId,
          payer: signer.pubkey,
          dcloneMint,
          cloneIdHash: selectedClone.pool.cloneIdHash,
          payerDcloneAta: dcloneAta.ata,
          amountDclone: dcloneToSpend,
        })
      );
      return sendSignedTx(conn, signer, ixs);
    });

  const handleCreateClone = () =>
    runAction(`发布 AI 克隆体币 $${newCloneSymbol.toUpperCase()}`, async () => {
      if (!signer || !snapshot) throw new Error("缺少链上状态");
      const programId = new PublicKey(DEPLOYMENT.programId);
      const dcloneMint = new PublicKey(DEPLOYMENT.dcloneMint);
      const dcloneAta = ensureAtaIx(signer.pubkey, signer.pubkey, dcloneMint);
      const h = await hashCloneId(newCloneId.trim());
      return sendSignedTx(conn, signer, [
        buildCreateCloneTokenIx({
          programId,
          creator: signer.pubkey,
          dcloneMint,
          creatorDcloneAta: dcloneAta.ata,
          cloneIdHash: h,
          name: newCloneName.trim(),
          symbol: newCloneSymbol.trim().toUpperCase(),
          uri: `https://mydeepclone.com/public-clones/${newCloneId.trim()}`,
          accessThreshold: parseUnits(newCloneThreshold, DCLONE_DECIMALS),
        }),
      ]);
    });

  const handleClaimFees = () =>
    runAction(`提取创作者分润`, async () => {
      if (!signer || !selectedClone) throw new Error("缺少链上状态");
      const programId = new PublicKey(DEPLOYMENT.programId);
      const dcloneMint = new PublicKey(DEPLOYMENT.dcloneMint);
      const dcloneAta = ensureAtaIx(signer.pubkey, signer.pubkey, dcloneMint);
      return sendSignedTx(conn, signer, [
        dcloneAta.ix,
        buildClaimCreatorFeesIx({
          programId,
          creator: signer.pubkey,
          dcloneMint,
          cloneIdHash: selectedClone.pool.cloneIdHash,
          creatorDcloneAta: dcloneAta.ata,
        }),
      ]);
    });

  const handleStableSwap = () =>
    runAction(`USDC ↔ $DCLONE 兑换`, async () => {
      if (!signer || !snapshot) throw new Error("缺少链上状态");
      const programId = new PublicKey(DEPLOYMENT.programId);
      const dcloneMint = new PublicKey(DEPLOYMENT.dcloneMint);
      const usdcMint = new PublicKey(DEPLOYMENT.usdcMint);
      const dcloneAta = ensureAtaIx(signer.pubkey, signer.pubkey, dcloneMint);
      const usdcAta = ensureAtaIx(signer.pubkey, signer.pubkey, usdcMint);
      if (swapDir === "USDC_TO_DCLONE") {
        const amt = parseUnits(swapAmount, USDC_DECIMALS);
        const q = quoteStableToDclone(
          amt,
          snapshot.stableUsdcReserve,
          snapshot.stableDcloneReserve,
          snapshot.stablePool?.feeBps ?? 30
        );
        return sendSignedTx(conn, signer, [
          dcloneAta.ix,
          buildSwapStableForDcloneIx({
            programId,
            user: signer.pubkey,
            dcloneMint,
            stableMint: usdcMint,
            userStableAta: usdcAta.ata,
            userDcloneAta: dcloneAta.ata,
            amountInStable: amt,
            minOutDclone: (q * 98n) / 100n,
          }),
        ]);
      } else {
        const amt = parseUnits(swapAmount, DCLONE_DECIMALS);
        const q = quoteStableToDclone(
          amt,
          snapshot.stableDcloneReserve,
          snapshot.stableUsdcReserve,
          snapshot.stablePool?.feeBps ?? 30
        );
        return sendSignedTx(conn, signer, [
          usdcAta.ix,
          buildSwapDcloneForStableIx({
            programId,
            user: signer.pubkey,
            dcloneMint,
            stableMint: usdcMint,
            userDcloneAta: dcloneAta.ata,
            userStableAta: usdcAta.ata,
            amountInDclone: amt,
            minOutStable: (q * 98n) / 100n,
          }),
        ]);
      }
    });

  const userCloneBal =
    selectedClone && balances
      ? balances.clones[selectedClone.pool.cloneMint.toBase58()] ?? 0n
      : 0n;
  const passUnlocked =
    selectedClone !== null && userCloneBal >= selectedClone.pool.accessThreshold;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <img
            src="./mydeepclone-logo.png"
            alt="MyDeepClone ($DCLONE)"
            style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover" }}
          />
          <div>
            <h1>MyDeepClone Protocol · $DCLONE</h1>
            <p>
              Solana BTC 级稀缺母币 + 4 年减半锁仓 + AI 克隆体永久 5 折协议（
              {DEPLOYMENT.network === "localnet" ? "本机 Solana 节点实时读回" : "公开 Solana Devnet 实时读回"}
              ）
            </p>
          </div>
        </div>
        <div className="topbar-actions">
          <span className="pill green">
            <CheckCircle2 size={14} />{" "}
            {DEPLOYMENT.network === "localnet" ? "Solana Localnet Live" : "Solana Devnet Live"}
          </span>
          <button className="btn" onClick={refresh} disabled={loading}>
            <RefreshCw size={14} /> 刷新链上状态
          </button>
          {signer ? (
            <>
              <span className="pill cyan mono">
                <Wallet size={14} /> {signer.label}: {shortAddr(signer.pubkey.toBase58())}
              </span>
              {(DEPLOYMENT.localFaucetUrl || signer.kind === "burner") && (
                <button className="btn gold" onClick={requestTestFaucet} disabled={busy}>
                  {DEPLOYMENT.localFaucetUrl
                    ? "领测试包 (5 SOL + 2k USDC + 5k $DCLONE)"
                    : "领测试 SOL"}
                </button>
              )}
            </>
          ) : (
            <>
              <button className="btn primary" onClick={connectPhantom}>
                <Wallet size={14} /> 连接 Phantom 钱包
              </button>
              <button className="btn" onClick={connectBurner}>
                Devnet 临时测试钱包
              </button>
            </>
          )}
        </div>
      </header>

      {toast && (
        <div className={`toast ${toast.kind === "error" ? "error" : ""}`}>
          <span>{toast.text}</span>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            {toast.tx && (
              <a className="link mono" href={solscanTxUrl(toast.tx)} target="_blank" rel="noreferrer">
                Solscan 查证 <ExternalLink size={12} />
              </a>
            )}
            <button className="btn" style={{ padding: "4px 8px" }} onClick={() => setToast(null)}>
              关闭
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="toast error">
          <span>链上读取失败：{errorMsg}</span>
        </div>
      )}

      {/* HERO: BTC-GRADE SCARCITY & HALVING */}
      <section className="grid-2">
        <div className="card">
          <div className="card-title">
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <ShieldCheck size={16} color="#38bdf8" /> $DCLONE 母币 · BTC 级稀缺铁律（链上实时读回）
            </span>
            <a
              className="link mono"
              style={{ fontSize: 12 }}
              href={solscanAccountUrl(DEPLOYMENT.dcloneMint)}
              target="_blank"
              rel="noreferrer"
            >
              {shortAddr(DEPLOYMENT.dcloneMint)} <ExternalLink size={12} />
            </a>
          </div>

          <div className="big-num">
            {snapshot ? formatUnits(snapshot.dcloneLiveSupply, DCLONE_DECIMALS, 4) : "Loading..."}{" "}
            <span style={{ fontSize: 16, color: "#94a3b8", fontWeight: 500 }}>
              / 21,000,000 $DCLONE
            </span>
          </div>

          <div className="badges-row">
            <span className="pill green">
              <Lock size={13} /> Mint Authority ={" "}
              {snapshot?.dcloneMintRevoked ? "REVOKED (永不可增发)" : "CHECK"}
            </span>
            <span className="pill green">
              <ShieldCheck size={13} /> Freeze Authority ={" "}
              {snapshot?.dcloneFreezeRevoked ? "REVOKED (永不可冻结)" : "CHECK"}
            </span>
            <span className="pill amber">
              <Flame size={13} /> 不可销毁地板 ={" "}
              {snapshot
                ? formatUnits(snapshot.protocol.dcloneMinSupplyFloor, DCLONE_DECIMALS, 0)
                : "2,100,000"}{" "}
              (10% 永不烧光)
            </span>
          </div>

          <div className="supply-bar" title="金色=10%不可销毁地板 | 蓝色=流通与锁仓 | 红色=已永久销毁">
            <div className="supply-floor" style={{ width: `${floorPct}%` }} />
            <div className="supply-circ" style={{ width: `${circAboveFloorPct}%` }} />
            <div className="supply-burned" style={{ width: `${Math.max(burnedPct, 0.5)}%` }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#94a3b8" }}>
            <span>金色：2,100,000 绝对地板（永不烧空）</span>
            <span>参考价：1 $DCLONE ≈ ${dcloneUsdPrice.toFixed(4)} USDC</span>
          </div>

          <div className="grid-3" style={{ marginTop: 14 }}>
            <div className="stat-box">
              <div className="label">累计永久销毁 ($DCLONE)</div>
              <div className="val" style={{ color: "#fb7185" }}>
                {formatUnits(dcloneBurnedTotal, DCLONE_DECIMALS, 4)}
              </div>
            </div>
            <div className="stat-box">
              <div className="label">克隆体底池永久锁仓</div>
              <div className="val" style={{ color: "#38bdf8" }}>
                {snapshot
                  ? formatUnits(snapshot.protocol.totalDcloneLocked, DCLONE_DECIMALS, 2)
                  : "0"}
              </div>
            </div>
            <div className="stat-box">
              <div className="label">链上 AI 模型调用次数</div>
              <div className="val" style={{ color: "#6ee7b7" }}>
                {snapshot ? snapshot.protocol.totalUsageCalls.toString() : "0"} 次
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-title">
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Cpu size={16} color="#f59e0b" /> BTC 减半模型创建机制（永不锁光）
            </span>
            <span className="pill amber mono">Epoch #{halvingInfo?.epoch.toString() ?? "0"}</span>
          </div>

          <div className="split-row">
            <span className="muted">已诞生 AI 克隆体数量</span>
            <span className="mono" style={{ fontWeight: 700 }}>
              {snapshot?.protocol.totalClones.toString() ?? "0"} 个
            </span>
          </div>
          <div className="split-row">
            <span className="muted">当前创建一个新模型需消耗</span>
            <span className="mono" style={{ fontWeight: 700, color: "#fcd34d" }}>
              {halvingInfo ? formatUnits(halvingInfo.cost, DCLONE_DECIMALS, 4) : "1,000"} $DCLONE
            </span>
          </div>
          <div className="split-row">
            <span className="muted">↳ 其中 80% 永久锁入克隆体底池</span>
            <span className="mono">
              {halvingInfo ? formatUnits(halvingInfo.lockAmt, DCLONE_DECIMALS, 4) : "800"} $DCLONE
            </span>
          </div>
          <div className="split-row">
            <span className="muted">↳ 其中 20% 链上实时 Burn 销毁</span>
            <span className="mono" style={{ color: "#fb7185" }}>
              {halvingInfo ? formatUnits(halvingInfo.actualBurn, DCLONE_DECIMALS, 4) : "200"} $DCLONE
            </span>
          </div>
          <div className="split-row">
            <span className="muted">距离下一次门槛减半</span>
            <span className="mono" style={{ color: "#7dd3fc" }}>
              还差 {halvingInfo?.clonesUntilNextHalving.toString() ?? "1000"} 个克隆体
            </span>
          </div>
          <div className="split-row">
            <span className="muted">无穷多模型数学消耗极限</span>
            <span className="mono" style={{ color: "#6ee7b7" }}>
              ≤ {halvingInfo ? formatUnits(halvingInfo.maxTheoreticalLock, DCLONE_DECIMALS, 0) : "2,000,000"} (&lt;9.53%)
            </span>
          </div>

          {balances && (
            <div
              style={{
                marginTop: 14,
                padding: "10px 12px",
                borderRadius: 10,
                background: "rgba(56,189,248,0.08)",
                border: "1px solid rgba(56,189,248,0.25)",
                fontSize: 12,
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 4 }}>当前钱包余额</div>
              <div className="mono">
                SOL: {balances.sol.toFixed(3)} · USDC: {formatUnits(balances.usdc, USDC_DECIMALS, 2)}{" "}
                · $DCLONE: {formatUnits(balances.dclone, DCLONE_DECIMALS, 2)}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* TABS */}
      <div className="tabs">
        <button className={`tab ${tab === "market" ? "active" : ""}`} onClick={() => setTab("market")}>
          <Sparkles size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          AI 克隆体币市场 · 持币解锁 &amp; 使用销毁
        </button>
        <button className={`tab ${tab === "launch" ? "active" : ""}`} onClick={() => setTab("launch")}>
          <Coins size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          一键发布新 AI 克隆体币
        </button>
        <button className={`tab ${tab === "swap" ? "active" : ""}`} onClick={() => setTab("swap")}>
          <ArrowRightLeft size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          USDC ↔ $DCLONE 兑换 &amp; 链上存证
        </button>
        <button className={`tab ${tab === "whitepaper" ? "active" : ""}`} onClick={() => setTab("whitepaper")}>
          <ShieldCheck size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
          白皮书 v1.2 &amp; 百亿算力锚定展厅
        </button>
      </div>

      {/* TAB 1: MARKET + TRADE + USAGE BURN */}
      {tab === "market" && (
        <>
          <div className="clone-list">
            {snapshot?.clones.map((c) => {
              const priceInDclone =
                c.cloneReserve > 0n
                  ? Number(c.dcloneReserve) / Number(c.cloneReserve)
                  : 0;
              const burned = snapshot.protocol.cloneTokenSupply - c.liveSupply;
              const isSelected = selectedClone?.pool.cloneMint.equals(c.pool.cloneMint);
              return (
                <div
                  key={c.pool.cloneMint.toBase58()}
                  className={`clone-card ${isSelected ? "selected" : ""}`}
                  onClick={() => setSelectedMint(c.pool.cloneMint.toBase58())}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 16 }}>
                        {c.pool.name}{" "}
                        <span className="mono" style={{ color: "#38bdf8" }}>
                          ${c.pool.symbol}
                        </span>
                      </div>
                      <div className="muted mono" style={{ fontSize: 11, marginTop: 2 }}>
                        Clone #{c.pool.cloneIndex.toString()} · Mint:{" "}
                        {shortAddr(c.pool.cloneMint.toBase58())}
                      </div>
                    </div>
                    <span className="pill green" style={{ fontSize: 11 }}>
                      {c.mintAuthorityRevoked ? "Mint=None" : "Check"}
                    </span>
                  </div>

                  <div style={{ marginTop: 12 }}>
                    <div className="split-row">
                      <span className="muted">实时单价</span>
                      <span className="mono">
                        {priceInDclone.toFixed(6)} $DCLONE (${(priceInDclone * dcloneUsdPrice).toFixed(6)})
                      </span>
                    </div>
                    <div className="split-row">
                      <span className="muted">底池永久锁仓</span>
                      <span className="mono">{formatUnits(c.dcloneReserve, DCLONE_DECIMALS, 2)} $DCLONE</span>
                    </div>
                    <div className="split-row">
                      <span className="muted">子币流通 / 已销毁</span>
                      <span className="mono">
                        {formatUnits(c.liveSupply, DCLONE_DECIMALS, 0)} /{" "}
                        <span style={{ color: "#fb7185" }}>{formatUnits(burned, DCLONE_DECIMALS, 2)}</span>
                      </span>
                    </div>
                    <div className="split-row">
                      <span className="muted">持币通行证门槛</span>
                      <span className="mono" style={{ color: "#fcd34d" }}>
                        ≥ {formatUnits(c.pool.accessThreshold, DCLONE_DECIMALS, 0)} ${c.pool.symbol}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {selectedClone && (
            <div className="grid-2">
              {/* TRADE CARD */}
              <div className="card">
                <div className="card-title">
                  <span>买卖 ${selectedClone.pool.symbol}（支持 USDC 一键原子购买）</span>
                  <span className="muted mono" style={{ fontSize: 11 }}>
                    1% 手续费：50% 创作者 + 50% 销毁 $DCLONE
                  </span>
                </div>

                <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                  <button
                    className={`btn ${payAsset === "USDC" ? "primary" : ""}`}
                    onClick={() => setPayAsset("USDC")}
                  >
                    用 USDC 原子直买
                  </button>
                  <button
                    className={`btn ${payAsset === "DCLONE" ? "primary" : ""}`}
                    onClick={() => setPayAsset("DCLONE")}
                  >
                    用 $DCLONE 购买
                  </button>
                </div>

                <div className="field">
                  <label>支付数量（{payAsset}）</label>
                  <input
                    className="input"
                    value={buyAmount}
                    onChange={(e) => setBuyAmount(e.target.value)}
                  />
                </div>
                <button
                  className="btn primary"
                  style={{ width: "100%", marginBottom: 18 }}
                  onClick={handleBuyClone}
                  disabled={busy}
                >
                  {payAsset === "USDC"
                    ? `原子交易：${buyAmount} USDC → $DCLONE → $${selectedClone.pool.symbol}`
                    : `买入 $${selectedClone.pool.symbol}`}
                </button>

                <div className="field">
                  <label>卖出数量（${selectedClone.pool.symbol} 换回 $DCLONE）</label>
                  <input
                    className="input"
                    value={sellAmount}
                    onChange={(e) => setSellAmount(e.target.value)}
                  />
                </div>
                <button
                  className="btn danger"
                  style={{ width: "100%" }}
                  onClick={handleSellClone}
                  disabled={busy}
                >
                  卖出 ${selectedClone.pool.symbol} → $DCLONE
                </button>
              </div>

              {/* AI USAGE CONSUMPTION & PASS GATE */}
              <div className="card">
                <div className="card-title">
                  <span>实用闭环：持币通行证 &amp; 调用 AI 模型消耗</span>
                  <span className={`pill ${passUnlocked ? "green" : "amber"}`}>
                    {passUnlocked ? "✓ 通行证已解锁" : "未达持币门槛"}
                  </span>
                </div>

                <div className="stat-box" style={{ marginBottom: 14 }}>
                  <div className="label">MyDeepClone 权益门控（免 Gas 实时读链）</div>
                  <div style={{ fontSize: 13, marginTop: 4 }}>
                    当前持有 <span className="mono">{formatUnits(userCloneBal, DCLONE_DECIMALS, 2)}</span>{" "}
                    ${selectedClone.pool.symbol} / 门槛{" "}
                    <span className="mono">
                      {formatUnits(selectedClone.pool.accessThreshold, DCLONE_DECIMALS, 0)}
                    </span>{" "}
                    — {passUnlocked ? "已解锁私密深度对话、语音合成与 API 额度！" : "买入达门槛即可自动解锁"}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
                  <button
                    className={`btn ${usageAsset === "DCLONE" ? "gold" : ""}`}
                    onClick={() => setUsageAsset("DCLONE")}
                  >
                    消耗 $DCLONE 调用模型
                  </button>
                  <button
                    className={`btn ${usageAsset === "USDC" ? "gold" : ""}`}
                    onClick={() => setUsageAsset("USDC")}
                  >
                    付 USDC 自动换币消耗
                  </button>
                </div>

                <div className="field">
                  <label>本次 AI 对话 / 语音 / API 消费额（{usageAsset}）</label>
                  <input
                    className="input"
                    value={usageAmount}
                    onChange={(e) => setUsageAmount(e.target.value)}
                  />
                </div>
                <div className="muted" style={{ fontSize: 12, marginBottom: 12 }}>
                  自动链上结算：<strong>70% 创作者收益</strong> +{" "}
                  <strong style={{ color: "#fb7185" }}>20% 回购并销毁 ${selectedClone.pool.symbol}</strong> +{" "}
                  <strong style={{ color: "#fb7185" }}>10% 永久销毁 $DCLONE</strong>（触及 10% 地板自动停止销毁，绝不烧光）
                </div>

                <button
                  className="btn gold"
                  style={{ width: "100%", marginBottom: 14 }}
                  onClick={handlePayUsage}
                  disabled={busy}
                >
                  <Flame size={15} /> 调用 {selectedClone.pool.name} 并链上结算销毁
                </button>

                <div className="split-row">
                  <span className="muted">创作者金库待提现收益</span>
                  <span className="mono">
                    {formatUnits(selectedClone.creatorFeeBalance, DCLONE_DECIMALS, 4)} $DCLONE
                  </span>
                </div>
                <div className="split-row">
                  <span className="muted">累计模型调用 / 累计创作者收入</span>
                  <span className="mono">
                    {selectedClone.pool.totalUsageCalls.toString()} 次 /{" "}
                    {formatUnits(selectedClone.pool.totalCreatorFeesEarned, DCLONE_DECIMALS, 2)} $DCLONE
                  </span>
                </div>
                <button
                  className="btn"
                  style={{ width: "100%", marginTop: 10 }}
                  onClick={handleClaimFees}
                  disabled={busy || selectedClone.creatorFeeBalance === 0n}
                >
                  创作者一键提现分润（仅限创建者钱包）
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* TAB 2: LAUNCHPAD */}
      {tab === "launch" && (
        <div className="card" style={{ maxWidth: 680 }}>
          <div className="card-title">
            <span>一键发布新 AI 克隆体币（固定 100 万硬顶 · 原子销毁 Mint 权限）</span>
          </div>
          <div className="field">
            <label>MyDeepClone 唯一克隆体 ID（链上防重复发币）</label>
            <input
              className="input"
              value={newCloneId}
              onChange={(e) => setNewCloneId(e.target.value)}
            />
          </div>
          <div className="field">
            <label>克隆体名称（最多 32 字节）</label>
            <input
              className="input"
              value={newCloneName}
              onChange={(e) => setNewCloneName(e.target.value)}
            />
          </div>
          <div className="field">
            <label>代币代号 Ticker（如 JOEY / ELONAI）</label>
            <input
              className="input"
              value={newCloneSymbol}
              onChange={(e) => setNewCloneSymbol(e.target.value)}
            />
          </div>
          <div className="field">
            <label>持币通行证门槛（持有多少枚子币可解锁高级语音/私聊）</label>
            <input
              className="input"
              value={newCloneThreshold}
              onChange={(e) => setNewCloneThreshold(e.target.value)}
            />
          </div>

          {halvingInfo && (
            <div className="stat-box" style={{ marginBottom: 16 }}>
              <div className="label">本次发布将按 BTC 减半公式原子执行（Epoch #{halvingInfo.epoch.toString()}）</div>
              <div className="mono" style={{ fontSize: 13, marginTop: 6 }}>
                总需 {formatUnits(halvingInfo.cost, DCLONE_DECIMALS, 4)} $DCLONE → 永久锁入底池{" "}
                {formatUnits(halvingInfo.lockAmt, DCLONE_DECIMALS, 4)} + 实时烧毁{" "}
                {formatUnits(halvingInfo.actualBurn, DCLONE_DECIMALS, 4)}；铸造 1,000,000 $
                {newCloneSymbol.toUpperCase()} 并当场撤销 Mint Authority！
              </div>
            </div>
          )}

          <button className="btn primary" style={{ width: "100%" }} onClick={handleCreateClone} disabled={busy}>
            上链创建 AI 克隆体币
          </button>
        </div>
      )}

      {/* TAB 3: USDC SWAP & PROOFS */}
      {tab === "swap" && (
        <div className="grid-2">
          <div className="card">
            <div className="card-title">
              <span>USDC ↔ $DCLONE 原生稳定币兑换池（0.30% LP 费）</span>
            </div>
            <div className="stat-box" style={{ marginBottom: 14 }}>
              <div className="label">Devnet 流动池实时储备</div>
              <div className="mono" style={{ fontSize: 14, marginTop: 4 }}>
                {snapshot ? formatUnits(snapshot.stableUsdcReserve, USDC_DECIMALS, 2) : "0"} USDC ⇄{" "}
                {snapshot ? formatUnits(snapshot.stableDcloneReserve, DCLONE_DECIMALS, 2) : "0"} $DCLONE
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <button
                className={`btn ${swapDir === "USDC_TO_DCLONE" ? "primary" : ""}`}
                onClick={() => setSwapDir("USDC_TO_DCLONE")}
              >
                USDC → $DCLONE
              </button>
              <button
                className={`btn ${swapDir === "DCLONE_TO_USDC" ? "primary" : ""}`}
                onClick={() => setSwapDir("DCLONE_TO_USDC")}
              >
                $DCLONE → USDC
              </button>
            </div>
            <div className="field">
              <label>输入数量（{swapDir === "USDC_TO_DCLONE" ? "USDC" : "$DCLONE"}）</label>
              <input
                className="input"
                value={swapAmount}
                onChange={(e) => setSwapAmount(e.target.value)}
              />
            </div>
            <button className="btn primary" style={{ width: "100%" }} onClick={handleStableSwap} disabled={busy}>
              立即链上兑换
            </button>
          </div>

          <div className="card">
            <div className="card-title">
              <span>Solana Devnet 实证地址与交易哈希（点击 Solscan 验真）</span>
            </div>
            {[
              ["Program ID (智能合约 SBPF v3)", DEPLOYMENT.programId],
              ["Metaplex 正式命名图标样本 (MyDeepClone)", DEPLOYMENT.metaplexBrandedMint?.mint || DEPLOYMENT.dcloneMint],
              ["$DCLONE 母币 Mint (21M 硬顶)", DEPLOYMENT.dcloneMint],
              ["BTC 4 年减半锁仓金库 (10.5M / 50%)", DEPLOYMENT.halvingVault?.vaultPda || DEPLOYMENT.protocolPda],
              ["创始人硬件钱包 (8M + 金库受益人)", DEPLOYMENT.hardwareWallet || DEPLOYMENT.deployer],
              ["早期空投运营池 (~1.5M)", DEPLOYMENT.genesisTreasuryAddress || DEPLOYMENT.deployer],
              ["USDC/$DCLONE Pool PDA", DEPLOYMENT.stablePoolPda],
            ].map(([label, addr]) => (
              <div className="split-row" key={label}>
                <span className="muted">{label}</span>
                <a className="link mono" href={solscanAccountUrl(addr)} target="_blank" rel="noreferrer">
                  {shortAddr(addr)} <ExternalLink size={12} />
                </a>
              </div>
            ))}

            <div style={{ marginTop: 14, fontWeight: 700, fontSize: 12, color: "#94a3b8" }}>
              已验证的 Devnet 真实交易存证
            </div>
            {Object.entries(DEPLOYMENT.transactions).map(([k, sig]) => (
              <div className="split-row" key={k}>
                <span className="muted">{k}</span>
                <a className="link mono" href={solscanTxUrl(sig)} target="_blank" rel="noreferrer">
                  {shortAddr(sig)} <ExternalLink size={12} />
                </a>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: WHITEPAPER v1.2 & OFFICIAL VISUAL SHOWCASE */}
      {tab === "whitepaper" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="grid-2">
            <div className="card">
              <div className="card-title">
                <span>MyDeepClone ($DCLONE) 官方白皮书 v1.2 · 百亿美金算力总锚</span>
                <span className="pill amber">50 / 30 / 10 / 10</span>
              </div>
              <div style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 16 }}>
                <img
                  src="./mydeepclone-logo.png"
                  alt="MyDeepClone Official ∞ Logo"
                  style={{ width: 84, height: 84, borderRadius: "50%", border: "1px solid rgba(56,189,248,0.4)" }}
                />
                <div>
                  <div style={{ fontSize: 18, fontWeight: 700, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span>MyDeepClone ($DCLONE)</span>
                    <a
                      className="link mono"
                      style={{ fontSize: 12 }}
                      href="https://mydeepclone.com"
                      target="_blank"
                      rel="noreferrer"
                    >
                      mydeepclone.com <ExternalLink size={12} />
                    </a>
                    <a
                      className="link mono"
                      style={{ fontSize: 12 }}
                      href="https://github.com/mark-agi/deepclone-solana/blob/main/CLAIM_AIRDROP.md"
                      target="_blank"
                      rel="noreferrer"
                    >
                      自助领取 Devnet 体验币 <ExternalLink size={12} />
                    </a>
                  </div>
                  <div className="muted" style={{ marginTop: 4, lineHeight: 1.55 }}>
                    与顶级智慧对话的机会随时间越来越稀缺。$DCLONE 以比特币级 21,000,000 硬顶、
                    <strong>100 亿美金 Anthropic API 算力消耗锚定</strong> 与
                    <strong>前沿模型代际持续升级调用权</strong>（Claude / Gemini 持续免费升级），
                    赋能合规区永久 5 折体验与免会员直聊 20+ 公开克隆体。
                  </div>
                </div>
              </div>
              <div className="split-row">
                <span>50% · BTC 4 年减半生态锁仓金库 PDA（锁仓而非销毁）</span>
                <span className="mono" style={{ color: "#fcd34d" }}>10,500,000 $DCLONE</span>
              </div>
              <div className="split-row">
                <span>30% · 公开 DEX 流动性池 (Raydium/Meteora 锁 LP)</span>
                <span className="mono" style={{ color: "#38bdf8" }}>6,300,000 $DCLONE</span>
              </div>
              <div className="split-row">
                <span>10% · 创始人/团队长期锁仓 (硬件钱包承接)</span>
                <span className="mono">2,100,000 $DCLONE</span>
              </div>
              <div className="split-row">
                <span>10% · GitHub 自助小额领取 &amp; 早期体验预留池（绝不乱空投）</span>
                <span className="mono" style={{ color: "#6ee7b7" }}>2,100,000 $DCLONE</span>
              </div>
              <div
                style={{
                  marginTop: 14,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: "rgba(251,113,133,0.08)",
                  border: "1px solid rgba(251,113,133,0.28)",
                  fontSize: 12,
                  lineHeight: 1.65,
                }}
              >
                <strong style={{ color: "#fda4af" }}>v1.2 百亿美金算力总锚 × 15 轮精准闭环自毁（澄清：无 50% 自毁）：</strong>
                <br />
                ① <strong>Anthropic API 100 亿美金总锚</strong>：每消耗 $1.00 官方 API 算力（用户 5 折实付 $0.50）永久销毁 <code>0.001575 $DCLONE</code>（标准深度对话约 <code>0.0000315</code> 枚，需 5,000 亿次对话才烧到底仓）；
                <br />
                ② <strong>5% → +1% 恰好 15 轮收口</strong>：真实对话每累计烧掉 5%（105 万枚），专项储备追加销毁 1%（21 万枚），15 轮合计 75%+15%=90%（1,890 万枚），零余数精准收口；
                <br />
                ③ <strong>10% 防烧光硬地板（2,100,000 枚）</strong>：代码锁底永不烧空；智能体发布保持应用层弹性（早期可免费创建）。
              </div>
            </div>

            <div className="card">
              <div className="card-title">
                <span>Metaplex 不可篡改命名 · 两层治理 &amp; 开源入口</span>
              </div>
              {DEPLOYMENT.metaplexBrandedMint && (
                <div className="stat-box" style={{ marginBottom: 14 }}>
                  <div className="label">Solana Devnet 不可篡改 Metaplex 元数据已上链验证</div>
                  <div className="mono" style={{ fontSize: 12, marginTop: 6 }}>
                    Name: <strong>{DEPLOYMENT.metaplexBrandedMint.name}</strong> · Symbol:{" "}
                    <strong>{DEPLOYMENT.metaplexBrandedMint.symbol}</strong> · Mutable:{" "}
                    <strong style={{ color: "#6ee7b7" }}>false (永久锁定)</strong>
                  </div>
                  <div style={{ marginTop: 8, display: "flex", gap: 14, flexWrap: "wrap" }}>
                    <a
                      className="link mono"
                      style={{ fontSize: 12 }}
                      href={DEPLOYMENT.metaplexBrandedMint.solscanUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Solscan 命名实链 <ExternalLink size={12} />
                    </a>
                    <a
                      className="link mono"
                      style={{ fontSize: 12 }}
                      href="https://github.com/mark-agi/deepclone-solana"
                      target="_blank"
                      rel="noreferrer"
                    >
                      GitHub 开源仓库 <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              )}
              <div className="split-row">
                <span className="muted">官方平台入口</span>
                <a className="link mono" href="https://mydeepclone.com" target="_blank" rel="noreferrer">
                  https://mydeepclone.com <ExternalLink size={12} />
                </a>
              </div>
              <div className="split-row">
                <span className="muted">宪法层（永不可改）</span>
                <span>21M 硬顶 · Mint/Freeze=None · 10% 底仓 · 50% 4 年减半锁</span>
              </div>
              <div className="split-row">
                <span className="muted">参数校准层（稳态后可锁死）</span>
                <span>智能体建造成本可先免费开放，稳定期后硬件钱包可永久放弃升级权</span>
              </div>
              <div className="split-row">
                <span className="muted">克制自助领体验币</span>
                <a
                  className="link"
                  href="https://github.com/mark-agi/deepclone-solana/blob/main/CLAIM_AIRDROP.md"
                  target="_blank"
                  rel="noreferrer"
                >
                  GitHub 公开小额自愿领取（不乱空投） <ExternalLink size={12} />
                </a>
              </div>
              <div className="split-row">
                <span className="muted">双路由地区合规隔离</span>
                <span>默认/中国区 0 暴露；合规国家签字确认后可用永久 5 折</span>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-title">
              <span>MyDeepClone 官网产品实景与数字人格生态展示（点击前往 mydeepclone.com）</span>
              <a className="link mono" style={{ fontSize: 12 }} href="https://mydeepclone.com" target="_blank" rel="noreferrer">
                访问官网实体验证 <ExternalLink size={12} />
              </a>
            </div>
            <div className="grid-3">
              {[
                {
                  src: "./visuals/identity-orbit-hero.png",
                  title: "AI 人格克隆核心引擎 · Identity Orbit",
                  desc: "多模态声音、记忆与逻辑沉淀，支持免会员直聊 20+ 公开克隆体与永久 5 折调用。",
                },
                {
                  src: "./visuals/oral-history-session-v6.png",
                  title: "声音与记忆传承 · Oral History Session",
                  desc: "与时间对抗：珍贵口述史与人生经验沉淀为可随时对话的永久数字分身。",
                },
                {
                  src: "./visuals/ascendant-virtual-human-v6.png",
                  title: "数字永生分身 · Ascendant Virtual Human",
                  desc: "接入 Claude / Gemini 前沿大模型，随底层模型升级持续进化交互能力。",
                },
              ].map((item) => (
                <a
                  key={item.src}
                  href="https://mydeepclone.com"
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    textDecoration: "none",
                    color: "inherit",
                    display: "flex",
                    flexDirection: "column",
                    borderRadius: 12,
                    overflow: "hidden",
                    border: "1px solid rgba(148,163,184,0.22)",
                    background: "rgba(15,23,42,0.55)",
                  }}
                >
                  <img
                    src={item.src}
                    alt={item.title}
                    style={{ width: "100%", height: 170, objectFit: "cover", display: "block" }}
                  />
                  <div style={{ padding: "12px 14px" }}>
                    <div style={{ fontWeight: 700, fontSize: 14, color: "#f8fafc" }}>{item.title}</div>
                    <div className="muted" style={{ fontSize: 12, marginTop: 6, lineHeight: 1.5 }}>
                      {item.desc}
                    </div>
                  </div>
                </a>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
