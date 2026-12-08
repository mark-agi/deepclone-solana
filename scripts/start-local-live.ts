import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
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
  createTransferInstruction,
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
const PROGRAM_SO = path.join(ROOT, "target", "deploy", "deepclone_factory.so");
const LEDGER_DIR = path.join(ROOT, "live-local-ledger");
const MANIFEST_PATH = path.join(ROOT, "web", "src", "config", "devnet-deployment.json");
const MYDEEPCLONE_CONFIG_PATH = path.resolve(
  ROOT,
  "../deepclone-v2/website/src/solana-protocol-config.json"
);
const RPC_URL = "http://127.0.0.1:8899";
const FAUCET_PORT = 8898;

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForValidator(conn: Connection, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await conn.getSlot();
      return;
    } catch {
      await sleep(400);
    }
  }
  throw new Error("Local solana-test-validator did not become ready");
}

async function sendTx(conn: Connection, tx: Transaction, signers: Keypair[]): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.feePayer = signers[0].publicKey;
  tx.sign(...signers);
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  return sig;
}

async function airdrop(conn: Connection, pubkey: PublicKey, sol = 20) {
  const sig = await conn.requestAirdrop(pubkey, sol * LAMPORTS_PER_SOL);
  const latest = await conn.getLatestBlockhash("confirmed");
  await conn.confirmTransaction({ signature: sig, ...latest }, "confirmed");
}

async function main() {
  if (!fs.existsSync(PROGRAM_SO)) {
    throw new Error(`Program binary not found: ${PROGRAM_SO}`);
  }

  const programKeypair = Keypair.generate();
  const programId = programKeypair.publicKey;
  fs.rmSync(LEDGER_DIR, { recursive: true, force: true });

  const solanaBin = path.join(
    process.env.HOME || "",
    ".local/share/solana/install/active_release/bin/solana-test-validator"
  );

  console.log("Starting persistent local Solana validator...");
  const validator: ChildProcess = spawn(
    solanaBin,
    [
      "--reset",
      "--ledger",
      LEDGER_DIR,
      "--bpf-program",
      programId.toBase58(),
      PROGRAM_SO,
      "--quiet",
    ],
    { stdio: "ignore" }
  );

  const shutdown = () => {
    try {
      validator.kill("SIGTERM");
    } catch {}
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  const conn = new Connection(RPC_URL, "confirmed");
  await waitForValidator(conn);
  console.log(`Local Solana RPC ready at ${RPC_URL} (Program: ${programId.toBase58()})`);

  const deployer = Keypair.generate();
  await airdrop(conn, deployer.publicKey, 50);

  // 1. Genesis $DCLONE (21,000,000 hard cap, 8 decimals, Mint=None, Freeze=None)
  const dcloneMint = await createMint(conn, deployer, deployer.publicKey, null, DCLONE_DECIMALS);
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

  // 2. Initialize ProtocolState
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

  // 3. Mock USDC + USDC <-> $DCLONE Pool (100,000 USDC / 1,000,000 $DCLONE)
  const usdcMint = await createMint(conn, deployer, deployer.publicKey, null, USDC_DECIMALS);
  const deployerUsdcAta = await createAssociatedTokenAccountIdempotent(
    conn,
    deployer,
    usdcMint,
    deployer.publicKey
  );
  await mintTo(conn, deployer, usdcMint, deployerUsdcAta, deployer, 1_000_000n * USDC_UNIT);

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

  // 3b. Lock 10,500,000 $DCLONE (50%) into BTC 4-Year Halving Lock Vault PDA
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

  // 4. Create 2 Flagship AI Clones ($ATLAS, $MARKAI)
  const cloneDefs = [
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
  const createdClones = [];
  for (const c of cloneDefs) {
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
  }

  // 5. Execute real atomic 50 USDC -> $ATLAS buy + 50 $DCLONE AI usage double-burn + claim
  const atlasHash = await hashCloneId(cloneDefs[0].cloneId);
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

  const finalDclone = await getMint(conn, dcloneMint);
  const finalAtlas = await getMint(conn, atlasPdas.cloneMint);
  const genesisTreasuryBal = (await getAccount(conn, deployerDcloneAta)).amount;

  const manifest = {
    network: "localnet",
    rpcUrl: RPC_URL,
    localFaucetUrl: `http://127.0.0.1:${FAUCET_PORT}/faucet`,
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
      dcloneLiveSupply: finalDclone.supply.toString(),
      dcloneBurnedTotal: (DCLONE_GENESIS_SUPPLY - finalDclone.supply).toString(),
      dcloneMintAuthorityRevoked: finalDclone.mintAuthority === null,
      dcloneFreezeAuthorityRevoked: finalDclone.freezeAuthority === null,
      atlasLiveSupply: finalAtlas.supply.toString(),
      atlasMintAuthorityRevoked: finalAtlas.mintAuthority === null,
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
  }

  console.log(`Live localnet manifest written to ${MANIFEST_PATH}`);
  console.log(`Genesis Treasury (${deployer.publicKey.toBase58()}): ${formatUnits(genesisTreasuryBal, 8)} $DCLONE`);
  console.log(`BTC 4-Year Halving Vault (${hvPdas.halvingVault.toBase58()}): 10,500,000 $DCLONE locked`);
  console.log(
    `$DCLONE live supply: ${formatUnits(finalDclone.supply, 8)} / 21,000,000 (burned ${formatUnits(DCLONE_GENESIS_SUPPLY - finalDclone.supply, 8)})`
  );
  console.log(
    `$ATLAS live supply:  ${formatUnits(finalAtlas.supply, 8)} / 1,000,000 (burned ${formatUnits(DEFAULT_CLONE_SUPPLY - finalAtlas.supply, 8)})`
  );

  // 6. Loopback-only Local Faucet Server (127.0.0.1:8898/faucet) for 1-click browser testing
  const server = http.createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method === "POST" && req.url === "/faucet") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", async () => {
        try {
          const { wallet } = JSON.parse(body) as { wallet: string };
          const recipient = new PublicKey(wallet);
          await airdrop(conn, recipient, 5);
          const recipientUsdcAta = await createAssociatedTokenAccountIdempotent(
            conn,
            deployer,
            usdcMint,
            recipient
          );
          const recipientDcloneAta = await createAssociatedTokenAccountIdempotent(
            conn,
            deployer,
            dcloneMint,
            recipient
          );
          const sig = await sendTx(
            conn,
            new Transaction()
              .add(
                createTransferInstruction(
                  deployerUsdcAta,
                  recipientUsdcAta,
                  deployer.publicKey,
                  2_000n * USDC_UNIT
                )
              )
              .add(
                createTransferInstruction(
                  deployerDcloneAta,
                  recipientDcloneAta,
                  deployer.publicKey,
                  5_000n * DCLONE_UNIT
                )
              ),
            [deployer]
          );
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              ok: true,
              signature: sig,
              funded: { sol: 5, usdc: 2000, dclone: 5000 },
            })
          );
        } catch (e: any) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: e?.message || String(e) }));
        }
      });
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });

  server.listen(FAUCET_PORT, "127.0.0.1", () => {
    console.log(`LOCAL_LIVE_READY faucet=http://127.0.0.1:${FAUCET_PORT}/faucet rpc=${RPC_URL}`);
  });
}

main().catch((err) => {
  console.error("LOCAL LIVE START FAILED:", err);
  process.exit(1);
});
