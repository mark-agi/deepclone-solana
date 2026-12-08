import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
} from "@solana/web3.js";
import {
  AuthorityType,
  createAssociatedTokenAccountIdempotent,
  createMint,
  getAccount,
  getMint,
  mintTo,
  setAuthority,
} from "@solana/spl-token";
import {
  BTC_HALVING_EPOCH_SECS,
  BTC_HALVING_VAULT_AMOUNT,
  DCLONE_DECIMALS,
  DCLONE_GENESIS_SUPPLY,
  DCLONE_UNIT,
  DEFAULT_CLONE_MIN_FLOOR,
  DEFAULT_CLONE_SUPPLY,
  DEFAULT_CREATE_BURN_BPS,
  DEFAULT_DCLONE_MIN_FLOOR,
  DEFAULT_HALVING_INTERVAL,
  DEFAULT_INITIAL_CREATE_COST,
  DEFAULT_TRADE_FEE_BPS,
  USDC_DECIMALS,
  USDC_UNIT,
  buildBuyCloneTokenIx,
  buildClaimCreatorFeesIx,
  buildCreateCloneTokenIx,
  buildInitializeHalvingVaultIx,
  buildInitializeProtocolIx,
  buildInitializeStablePoolIx,
  buildPayForUsageIx,
  buildSwapStableForDcloneIx,
  deriveClonePoolPdas,
  deriveHalvingVaultPdas,
  deriveProtocolPda,
  deriveStablePoolPdas,
  formatUnits,
  hashCloneId,
  quoteBuyClone,
  quoteStableToDclone,
} from "../sdk/src/index.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const KEYS_DIR = path.join(ROOT, ".keys");
const DEPLOYER_KEY_PATH = path.join(KEYS_DIR, "devnet-deployer.json");
const PROGRAM_KEY_PATH = path.join(KEYS_DIR, "devnet-program.json");
const PROGRAM_SO = path.join(ROOT, "target", "deploy", "deepclone_factory.so");
const MANIFEST_PATH = path.join(ROOT, "web", "src", "config", "devnet-deployment.json");
const MYDEEPCLONE_CONFIG_PATH = path.resolve(
  ROOT,
  "../deepclone-v2/website/src/solana-protocol-config.json"
);
const DEVNET_RPC = "https://api.devnet.solana.com";
const SOLANA_BIN = path.join(
  process.env.HOME || "",
  ".local/share/solana/install/active_release/bin/solana"
);

async function sendTx(conn: Connection, tx: Transaction, signers: Keypair[]): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.feePayer = signers[0].publicKey;
  tx.sign(...signers);
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  return sig;
}

function loadOrCreateKeypair(filePath: string): Keypair {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (fs.existsSync(filePath)) {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as number[];
    return Keypair.fromSecretKey(Uint8Array.from(raw));
  }
  const kp = Keypair.generate();
  fs.writeFileSync(filePath, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  return kp;
}

async function ensureDevnetSol(conn: Connection, pubkey: PublicKey, minSol: number) {
  let bal = await conn.getBalance(pubkey);
  console.log(`Deployer ${pubkey.toBase58()} balance: ${(bal / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
  let attempts = 0;
  while (bal < minSol * LAMPORTS_PER_SOL && attempts < 5) {
    attempts++;
    console.log(`Requesting Devnet airdrop (attempt ${attempts})...`);
    try {
      const sig = await conn.requestAirdrop(pubkey, 2 * LAMPORTS_PER_SOL);
      await conn.confirmTransaction(sig, "confirmed");
    } catch (e: any) {
      console.warn(`Airdrop attempt ${attempts} warning: ${e?.message || e}`);
      await new Promise((r) => setTimeout(r, 3000));
    }
    bal = await conn.getBalance(pubkey);
    console.log(`Updated balance: ${(bal / LAMPORTS_PER_SOL).toFixed(4)} SOL`);
  }
  if (bal < minSol * LAMPORTS_PER_SOL) {
    throw new Error(
      `Insufficient Devnet SOL (${(bal / LAMPORTS_PER_SOL).toFixed(4)} < ${minSol}). Fund ${pubkey.toBase58()} via https://faucet.solana.com and rerun.`
    );
  }
}

async function main() {
  if (!fs.existsSync(PROGRAM_SO)) {
    throw new Error(`Program binary not found: ${PROGRAM_SO}`);
  }
  const conn = new Connection(DEVNET_RPC, "confirmed");
  const deployer = loadOrCreateKeypair(DEPLOYER_KEY_PATH);
  const programKeypair = loadOrCreateKeypair(PROGRAM_KEY_PATH);
  const programId = programKeypair.publicKey;

  const soSize = fs.statSync(PROGRAM_SO).size;
  const neededSol = Math.max(1.5, Math.ceil(((soSize * 2) / 100_000) * 1.1) * 0.2);
  console.log(`Program binary size: ${(soSize / 1024).toFixed(1)} KB`);

  const existingProg = await conn.getAccountInfo(programId);
  if (!existingProg) {
    await ensureDevnetSol(conn, deployer.publicKey, Math.min(neededSol, 2.5));
    console.log(`Deploying program ${programId.toBase58()} to Solana Devnet...`);
    execFileSync(
      SOLANA_BIN,
      [
        "program",
        "deploy",
        PROGRAM_SO,
        "--url",
        DEVNET_RPC,
        "--keypair",
        DEPLOYER_KEY_PATH,
        "--program-id",
        PROGRAM_KEY_PATH,
      ],
      { stdio: "inherit" }
    );
  } else {
    console.log(`Program ${programId.toBase58()} already deployed on Devnet.`);
  }

  console.log("Creating BTC-Grade $DCLONE (21,000,000 hard cap, 8 decimals)...");
  const dcloneMint = await createMint(
    conn,
    deployer,
    deployer.publicKey,
    null,
    DCLONE_DECIMALS
  );
  const deployerDcloneAta = await createAssociatedTokenAccountIdempotent(
    conn,
    deployer,
    dcloneMint,
    deployer.publicKey
  );
  const txMintGenesis = await mintTo(
    conn,
    deployer,
    dcloneMint,
    deployerDcloneAta,
    deployer,
    DCLONE_GENESIS_SUPPLY
  );
  const txRevokeMint = await setAuthority(
    conn,
    deployer,
    dcloneMint,
    deployer,
    AuthorityType.MintTokens,
    null
  );

  // Verify revoked on-chain
  const verifiedMint = await getMint(conn, dcloneMint);
  if (verifiedMint.mintAuthority !== null || verifiedMint.freezeAuthority !== null) {
    throw new Error("CRITICAL: $DCLONE authorities were not revoked!");
  }
  console.log(`$DCLONE Mint: ${dcloneMint.toBase58()} (Mint=None, Freeze=None verified!)`);

  // Initialize ProtocolState
  const txInitProtocol = await sendTx(
    conn,
    new Transaction().add(
      buildInitializeProtocolIx({
        programId,
        authority: deployer.publicKey,
        dcloneMint,
        initialCreateCost: DEFAULT_INITIAL_CREATE_COST,
        halvingInterval: DEFAULT_HALVING_INTERVAL,
        createBurnBps: DEFAULT_CREATE_BURN_BPS,
        tradeFeeBps: DEFAULT_TRADE_FEE_BPS,
        dcloneMinSupplyFloor: DEFAULT_DCLONE_MIN_FLOOR,
        cloneTokenSupply: DEFAULT_CLONE_SUPPLY,
        cloneMinSupplyFloor: DEFAULT_CLONE_MIN_FLOOR,
      })
    ),
    [deployer]
  );
  const [protocolPda] = deriveProtocolPda(programId, dcloneMint);
  console.log(`Protocol PDA: ${protocolPda.toBase58()} (tx: ${txInitProtocol})`);

  // Create Mock Devnet USDC + seed USDC <-> $DCLONE liquidity pool
  const usdcMint = await createMint(conn, deployer, deployer.publicKey, null, USDC_DECIMALS);
  const deployerUsdcAta = await createAssociatedTokenAccountIdempotent(
    conn,
    deployer,
    usdcMint,
    deployer.publicKey
  );
  await mintTo(conn, deployer, usdcMint, deployerUsdcAta, deployer, 500_000n * USDC_UNIT);

  const txInitStable = await sendTx(
    conn,
    new Transaction().add(
      buildInitializeStablePoolIx({
        programId,
        authority: deployer.publicKey,
        dcloneMint,
        stableMint: usdcMint,
        authorityStableAta: deployerUsdcAta,
        authorityDcloneAta: deployerDcloneAta,
        feeBps: 30,
        initialStableAmount: 100_000n * USDC_UNIT,
        initialDcloneAmount: 1_000_000n * DCLONE_UNIT,
      })
    ),
    [deployer]
  );
  const stablePdas = deriveStablePoolPdas(programId, protocolPda, usdcMint);
  console.log(`USDC Pool PDA: ${stablePdas.stablePool.toBase58()} (tx: ${txInitStable})`);

  // Lock 10,500,000 $DCLONE (50%) into BTC 4-Year Halving Lock Vault PDA
  const vaultId = "btc-reserve-4yr-v1";
  const vaultHash = await hashCloneId(vaultId);
  const hvPdas = deriveHalvingVaultPdas(programId, protocolPda, vaultHash);
  const txInitHalvingVault = await sendTx(
    conn,
    new Transaction().add(
      buildInitializeHalvingVaultIx({
        programId,
        funder: deployer.publicKey,
        dcloneMint,
        beneficiary: deployer.publicKey,
        funderDcloneAta: deployerDcloneAta,
        vaultIdHash: vaultHash,
        totalLocked: BTC_HALVING_VAULT_AMOUNT,
        epochDurationSecs: BTC_HALVING_EPOCH_SECS,
      })
    ),
    [deployer]
  );
  console.log(`BTC 4-Year Halving Vault (10.5M $DCLONE locked): ${hvPdas.halvingVault.toBase58()} (tx: ${txInitHalvingVault})`);

  // Create 2 Flagship AI Clones
  const clones = [
    {
      cloneId: "atlas-deepclone-01",
      name: "Atlas AI Clone",
      symbol: "ATLAS",
      uri: "https://mydeepclone.com/public-clones/atlas",
      accessThreshold: 500n * DCLONE_UNIT,
    },
    {
      cloneId: "mark-founder-ai-02",
      name: "Mark Founder Clone",
      symbol: "MARKAI",
      uri: "https://mydeepclone.com/public-clones/mark",
      accessThreshold: 1_000n * DCLONE_UNIT,
    },
  ];

  const createdClones: Array<{
    cloneId: string;
    cloneIdHashHex: string;
    name: string;
    symbol: string;
    uri: string;
    clonePool: string;
    cloneMint: string;
    dcloneVault: string;
    cloneVault: string;
    creatorFeeVault: string;
    createTx: string;
  }> = [];

  for (const c of clones) {
    const h = await hashCloneId(c.cloneId);
    const pdas = deriveClonePoolPdas(programId, protocolPda, h);
    const tx = await sendTx(
      conn,
      new Transaction().add(
        buildCreateCloneTokenIx({
          programId,
          creator: deployer.publicKey,
          dcloneMint,
          creatorDcloneAta: deployerDcloneAta,
          cloneIdHash: h,
          name: c.name,
          symbol: c.symbol,
          uri: c.uri,
          accessThreshold: c.accessThreshold,
        })
      ),
      [deployer]
    );
    createdClones.push({
      cloneId: c.cloneId,
      cloneIdHashHex: Buffer.from(h).toString("hex"),
      name: c.name,
      symbol: c.symbol,
      uri: c.uri,
      clonePool: pdas.clonePool.toBase58(),
      cloneMint: pdas.cloneMint.toBase58(),
      dcloneVault: pdas.dcloneVault.toBase58(),
      cloneVault: pdas.cloneVault.toBase58(),
      creatorFeeVault: pdas.creatorFeeVault.toBase58(),
      createTx: tx,
    });
    console.log(`Created ${c.symbol} (${pdas.cloneMint.toBase58()}) tx: ${tx}`);
  }

  // Execute live atomic USDC -> $DCLONE -> $ATLAS buy
  const atlasHash = await hashCloneId(clones[0].cloneId);
  const atlasPdas = deriveClonePoolPdas(programId, protocolPda, atlasHash);
  const deployerAtlasAta = await createAssociatedTokenAccountIdempotent(
    conn,
    deployer,
    atlasPdas.cloneMint,
    deployer.publicKey
  );
  const sVault = (await getAccount(conn, stablePdas.stableVault)).amount;
  const dVault = (await getAccount(conn, stablePdas.dcloneVault)).amount;
  const usdcSpend = 50n * USDC_UNIT;
  const qDclone = quoteStableToDclone(usdcSpend, sVault, dVault, 30);
  const qAtlas = quoteBuyClone(
    qDclone,
    (await getAccount(conn, atlasPdas.dcloneVault)).amount,
    (await getAccount(conn, atlasPdas.cloneVault)).amount,
    DEFAULT_TRADE_FEE_BPS
  );
  const txAtomicUsdcBuy = await sendTx(
    conn,
    new Transaction()
      .add(
        buildSwapStableForDcloneIx({
          programId,
          user: deployer.publicKey,
          dcloneMint,
          stableMint: usdcMint,
          userStableAta: deployerUsdcAta,
          userDcloneAta: deployerDcloneAta,
          amountInStable: usdcSpend,
          minOutDclone: qDclone,
        })
      )
      .add(
        buildBuyCloneTokenIx({
          programId,
          buyer: deployer.publicKey,
          dcloneMint,
          cloneIdHash: atlasHash,
          buyerDcloneAta: deployerDcloneAta,
          buyerCloneAta: deployerAtlasAta,
          amountInDclone: qDclone,
          minOutClone: qAtlas.cloneOut,
        })
      ),
    [deployer]
  );
  console.log(`Atomic 50 USDC -> $ATLAS tx: ${txAtomicUsdcBuy}`);

  // Execute live AI model usage consumption (double burn!)
  const txUsageBurn = await sendTx(
    conn,
    new Transaction().add(
      buildPayForUsageIx({
        programId,
        payer: deployer.publicKey,
        dcloneMint,
        cloneIdHash: atlasHash,
        payerDcloneAta: deployerDcloneAta,
        amountDclone: 50n * DCLONE_UNIT,
      })
    ),
    [deployer]
  );
  console.log(`AI Usage Pay & Double Burn (50 $DCLONE) tx: ${txUsageBurn}`);

  // Claim creator fees
  const txClaimFees = await sendTx(
    conn,
    new Transaction().add(
      buildClaimCreatorFeesIx({
        programId,
        creator: deployer.publicKey,
        dcloneMint,
        cloneIdHash: atlasHash,
        creatorDcloneAta: deployerDcloneAta,
      })
    ),
    [deployer]
  );
  console.log(`Creator Fee Claim tx: ${txClaimFees}`);

  const finalDcloneMint = await getMint(conn, dcloneMint);
  const finalAtlasMint = await getMint(conn, atlasPdas.cloneMint);
  const genesisTreasuryBal = (await getAccount(conn, deployerDcloneAta)).amount;

  const manifest = {
    network: "devnet",
    rpcUrl: DEVNET_RPC,
    deployedAt: new Date().toISOString(),
    programId: programId.toBase58(),
    deployer: deployer.publicKey.toBase58(),
    genesisTreasuryAddress: deployer.publicKey.toBase58(),
    genesisTreasuryBalanceDclone: genesisTreasuryBal.toString(),
    dcloneMint: dcloneMint.toBase58(),
    usdcMint: usdcMint.toBase58(),
    protocolPda: protocolPda.toBase58(),
    stablePoolPda: stablePdas.stablePool.toBase58(),
    stableVaultPda: stablePdas.stableVault.toBase58(),
    stableDcloneVaultPda: stablePdas.dcloneVault.toBase58(),
    halvingVault: {
      vaultId,
      vaultPda: hvPdas.halvingVault.toBase58(),
      tokenVaultPda: hvPdas.tokenVault.toBase58(),
      beneficiary: deployer.publicKey.toBase58(),
      totalLocked: BTC_HALVING_VAULT_AMOUNT.toString(),
      epochDurationSecs: BTC_HALVING_EPOCH_SECS.toString(),
      initTx: txInitHalvingVault,
    },
    verifiedSnapshot: {
      dcloneGenesisSupply: DCLONE_GENESIS_SUPPLY.toString(),
      dcloneLiveSupply: finalDcloneMint.supply.toString(),
      dcloneBurnedTotal: (DCLONE_GENESIS_SUPPLY - finalDcloneMint.supply).toString(),
      dcloneMintAuthorityRevoked: finalDcloneMint.mintAuthority === null,
      dcloneFreezeAuthorityRevoked: finalDcloneMint.freezeAuthority === null,
      atlasLiveSupply: finalAtlasMint.supply.toString(),
      atlasMintAuthorityRevoked: finalAtlasMint.mintAuthority === null,
    },
    clones: createdClones,
    transactions: {
      mintGenesis: txMintGenesis,
      revokeMintAuthority: txRevokeMint,
      initProtocol: txInitProtocol,
      initStablePool: txInitStable,
      initBtcHalvingVault: txInitHalvingVault,
      atomicUsdcBuyAtlas: txAtomicUsdcBuy,
      aiUsageDoubleBurn: txUsageBurn,
      claimCreatorFees: txClaimFees,
    },
  };

  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  if (fs.existsSync(path.dirname(MYDEEPCLONE_CONFIG_PATH))) {
    fs.writeFileSync(MYDEEPCLONE_CONFIG_PATH, JSON.stringify(manifest, null, 2));
    console.log(`Synced MyDeepClone protocol config -> ${MYDEEPCLONE_CONFIG_PATH}`);
  }
  console.log(`\nManifest written to ${MANIFEST_PATH}`);
  console.log(`Genesis Treasury (${deployer.publicKey.toBase58()}): ${formatUnits(genesisTreasuryBal, 8)} $DCLONE ready for hardware wallet sweep`);
  console.log(
    `$DCLONE live supply: ${formatUnits(finalDcloneMint.supply, 8)} / 21,000,000 (burned ${formatUnits(DCLONE_GENESIS_SUPPLY - finalDcloneMint.supply, 8)})`
  );
  console.log(
    `$ATLAS live supply:  ${formatUnits(finalAtlasMint.supply, 8)} / 1,000,000 (burned ${formatUnits(DEFAULT_CLONE_SUPPLY - finalAtlasMint.supply, 8)})`
  );
}

main().catch((err) => {
  console.error("DEVNET DEPLOY FAILED:", err);
  process.exit(1);
});
