import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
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
  buildClaimHalvingReleaseIx,
  buildCreateCloneTokenIx,
  buildInitializeHalvingVaultIx,
  buildInitializeProtocolIx,
  buildInitializeStablePoolIx,
  buildPayForUsageIx,
  buildSellCloneTokenIx,
  buildSwapDcloneForStableIx,
  buildSwapStableForDcloneIx,
  buildTransferHalvingBeneficiaryIx,
  decodeClonePool,
  decodeHalvingVault,
  decodeProtocolState,
  decodeStablePool,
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
const LEDGER_DIR = path.join(ROOT, "test-ledger");
const RPC_URL = "http://127.0.0.1:8899";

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
      await sleep(500);
    }
  }
  throw new Error("solana-test-validator did not become ready in time");
}

async function expectFail(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (err) {
    console.log(`  [PASS - expected reject] ${label}`);
    return;
  }
  throw new Error(`Expected failure did NOT fail: ${label}`);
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

async function airdrop(conn: Connection, pubkey: PublicKey, sol = 10) {
  const sig = await conn.requestAirdrop(pubkey, sol * LAMPORTS_PER_SOL);
  const latest = await conn.getLatestBlockhash("confirmed");
  await conn.confirmTransaction({ signature: sig, ...latest }, "confirmed");
}

async function main() {
  if (!fs.existsSync(PROGRAM_SO)) {
    throw new Error(`Compiled program not found at ${PROGRAM_SO}. Run cargo-build-sbf first.`);
  }

  const programKeypair = Keypair.generate();
  const programId = programKeypair.publicKey;
  fs.rmSync(LEDGER_DIR, { recursive: true, force: true });

  const solanaBin = path.join(
    process.env.HOME || "",
    ".local/share/solana/install/active_release/bin/solana-test-validator"
  );

  console.log("1. Starting local solana-test-validator with deepclone_factory.so...");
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

  const cleanup = () => {
    try {
      validator.kill("SIGTERM");
    } catch {}
  };
  process.on("exit", cleanup);
  process.on("SIGINT", () => {
    cleanup();
    process.exit(1);
  });

  try {
    const conn = new Connection(RPC_URL, "confirmed");
    await waitForValidator(conn);
    console.log(`   Validator ready. Program ID: ${programId.toBase58()}`);

    const authority = Keypair.generate();
    const creator = Keypair.generate();
    const buyer = Keypair.generate();
    const attacker = Keypair.generate();
    await Promise.all([
      airdrop(conn, authority.publicKey, 20),
      airdrop(conn, creator.publicKey, 10),
      airdrop(conn, buyer.publicKey, 10),
      airdrop(conn, attacker.publicKey, 5),
    ]);

    // ------------------------------------------------------------------
    // TEST 1: BTC-Grade Genesis Mint Gate (Must revoke Mint + Freeze!)
    // ------------------------------------------------------------------
    console.log("\n2. Testing BTC-Grade Genesis $DCLONE Mint Gate...");
    const dcloneMint = await createMint(
      conn,
      authority,
      authority.publicKey,
      null, // Freeze authority = None
      DCLONE_DECIMALS
    );
    const authDcloneAta = await createAssociatedTokenAccountIdempotent(
      conn,
      authority,
      dcloneMint,
      authority.publicKey
    );
    await mintTo(conn, authority, dcloneMint, authDcloneAta, authority, DCLONE_GENESIS_SUPPLY);

    // Must FAIL while Mint Authority is NOT revoked
    await expectFail("InitializeProtocol rejects mintable $DCLONE", async () => {
      const tx = new Transaction().add(
        buildInitializeProtocolIx({
          programId,
          authority: authority.publicKey,
          dcloneMint,
          initialCreateCost: DEFAULT_INITIAL_CREATE_COST,
          halvingInterval: DEFAULT_HALVING_INTERVAL,
          createBurnBps: DEFAULT_CREATE_BURN_BPS,
          tradeFeeBps: DEFAULT_TRADE_FEE_BPS,
          dcloneMinSupplyFloor: DEFAULT_DCLONE_MIN_FLOOR,
          cloneTokenSupply: DEFAULT_CLONE_SUPPLY,
          cloneMinSupplyFloor: DEFAULT_CLONE_MIN_FLOOR,
        })
      );
      await sendTx(conn, tx, [authority]);
    });

    // Permanently revoke Mint Authority -> None
    await setAuthority(conn, authority, dcloneMint, authority, AuthorityType.MintTokens, null);
    const mintInfoGenesis = await getMint(conn, dcloneMint);
    assert.equal(mintInfoGenesis.decimals, 8);
    assert.equal(mintInfoGenesis.supply, DCLONE_GENESIS_SUPPLY);
    assert.equal(mintInfoGenesis.mintAuthority, null);
    assert.equal(mintInfoGenesis.freezeAuthority, null);

    // Now InitializeProtocol MUST SUCCEED
    await sendTx(
      conn,
      new Transaction().add(
        buildInitializeProtocolIx({
          programId,
          authority: authority.publicKey,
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
      [authority]
    );
    const [protocolPda] = deriveProtocolPda(programId, dcloneMint);
    const protoAcc = await conn.getAccountInfo(protocolPda);
    assert.ok(protoAcc);
    const proto = decodeProtocolState(protoAcc.data);
    assert.equal(proto.dcloneMinSupplyFloor, DEFAULT_DCLONE_MIN_FLOOR);
    console.log("  [PASS] $DCLONE 21M hard-cap verified (Mint=None, Freeze=None) & Protocol initialized");

    // ------------------------------------------------------------------
    // TEST 2: Native USDC Compatibility Pool + Bidirectional Swap
    // ------------------------------------------------------------------
    console.log("\n3. Testing Native USDC <-> $DCLONE Compatibility Pool...");
    const usdcMint = await createMint(conn, authority, authority.publicKey, null, USDC_DECIMALS);
    const authUsdcAta = await createAssociatedTokenAccountIdempotent(
      conn,
      authority,
      usdcMint,
      authority.publicKey
    );
    const buyerUsdcAta = await createAssociatedTokenAccountIdempotent(
      conn,
      buyer,
      usdcMint,
      buyer.publicKey
    );
    const buyerDcloneAta = await createAssociatedTokenAccountIdempotent(
      conn,
      buyer,
      dcloneMint,
      buyer.publicKey
    );
    const creatorDcloneAta = await createAssociatedTokenAccountIdempotent(
      conn,
      creator,
      dcloneMint,
      creator.publicKey
    );

    // Seed 100,000 USDC + 1,000,000 $DCLONE ($0.10 initial reference)
    await mintTo(conn, authority, usdcMint, authUsdcAta, authority, 200_000n * USDC_UNIT);
    await mintTo(conn, authority, usdcMint, buyerUsdcAta, authority, 5_000n * USDC_UNIT);

    await sendTx(
      conn,
      new Transaction().add(
        buildInitializeStablePoolIx({
          programId,
          authority: authority.publicKey,
          dcloneMint,
          stableMint: usdcMint,
          authorityStableAta: authUsdcAta,
          authorityDcloneAta: authDcloneAta,
          feeBps: 30,
          initialStableAmount: 100_000n * USDC_UNIT,
          initialDcloneAmount: 1_000_000n * DCLONE_UNIT,
        })
      ),
      [authority]
    );

    const { stablePool, stableVault, dcloneVault: stableDcloneVault } = deriveStablePoolPdas(
      programId,
      protocolPda,
      usdcMint
    );
    const expectedDclone = quoteStableToDclone(
      1_000n * USDC_UNIT,
      100_000n * USDC_UNIT,
      1_000_000n * DCLONE_UNIT,
      30
    );

    await sendTx(
      conn,
      new Transaction().add(
        buildSwapStableForDcloneIx({
          programId,
          user: buyer.publicKey,
          dcloneMint,
          stableMint: usdcMint,
          userStableAta: buyerUsdcAta,
          userDcloneAta: buyerDcloneAta,
          amountInStable: 1_000n * USDC_UNIT,
          minOutDclone: expectedDclone,
        })
      ),
      [buyer]
    );
    const buyerDcloneBal = (await getAccount(conn, buyerDcloneAta)).amount;
    assert.equal(buyerDcloneBal, expectedDclone);

    // Reverse swap $DCLONE -> USDC
    await sendTx(
      conn,
      new Transaction().add(
        buildSwapDcloneForStableIx({
          programId,
          user: buyer.publicKey,
          dcloneMint,
          stableMint: usdcMint,
          userDcloneAta: buyerDcloneAta,
          userStableAta: buyerUsdcAta,
          amountInDclone: 1_000n * DCLONE_UNIT,
          minOutStable: 1n,
        })
      ),
      [buyer]
    );
    const spState = decodeStablePool((await conn.getAccountInfo(stablePool))!.data);
    assert.ok(spState.totalVolumeStable > 1_000n * USDC_UNIT);
    console.log(
      `  [PASS] USDC <-> $DCLONE bidirectional swap works (1,000 USDC -> ${formatUnits(expectedDclone, 8)} $DCLONE)`
    );

    // ------------------------------------------------------------------
    // TEST 3: Create AI Clone Token (Lock + Burn + Clone Mint Revoked!)
    // ------------------------------------------------------------------
    console.log("\n4. Testing AI Clone Token Launchpad (Lock 80% + Burn 20% + Mint Revoked)...");
    // Fund creator with $DCLONE via swap or transfer from authority
    const { createTransferInstruction } = await import("@solana/spl-token");
    await sendTx(
      conn,
      new Transaction().add(
        createTransferInstruction(
          authDcloneAta,
          creatorDcloneAta,
          authority.publicKey,
          5_000n * DCLONE_UNIT
        )
      ),
      [authority]
    );

    const atlasHash = await hashCloneId("atlas-flagship-v1");
    const accessThreshold = 1_000n * DCLONE_UNIT; // Hold 1,000 $ATLAS to unlock pass

    await sendTx(
      conn,
      new Transaction().add(
        buildCreateCloneTokenIx({
          programId,
          creator: creator.publicKey,
          dcloneMint,
          creatorDcloneAta,
          cloneIdHash: atlasHash,
          name: "Atlas DeepClone",
          symbol: "ATLAS",
          uri: "https://mydeepclone.com/clones/atlas",
          accessThreshold,
        })
      ),
      [creator]
    );

    const atlasPdas = deriveClonePoolPdas(programId, protocolPda, atlasHash);
    const atlasMintInfo = await getMint(conn, atlasPdas.cloneMint);
    assert.equal(atlasMintInfo.decimals, 8);
    assert.equal(atlasMintInfo.supply, DEFAULT_CLONE_SUPPLY);
    assert.equal(atlasMintInfo.mintAuthority, null, "Clone token mint authority MUST be revoked");
    assert.equal(atlasMintInfo.freezeAuthority, null, "Clone token freeze authority MUST be None");

    const dcloneAfterCreate = (await getMint(conn, dcloneMint)).supply;
    assert.equal(
      DCLONE_GENESIS_SUPPLY - dcloneAfterCreate,
      200n * DCLONE_UNIT,
      "20% of 1,000 $DCLONE creation cost MUST be burned on-chain"
    );
    const poolDcloneBal = (await getAccount(conn, atlasPdas.dcloneVault)).amount;
    assert.equal(poolDcloneBal, 800n * DCLONE_UNIT, "80% MUST be permanently locked in clone pool");

    // Duplicate clone_id must fail
    await expectFail("Duplicate clone_id creation rejected", async () => {
      await sendTx(
        conn,
        new Transaction().add(
          buildCreateCloneTokenIx({
            programId,
            creator: creator.publicKey,
            dcloneMint,
            creatorDcloneAta,
            cloneIdHash: atlasHash,
            name: "Atlas Dup",
            symbol: "ATLAS",
            uri: "https://mydeepclone.com/clones/atlas",
            accessThreshold,
          })
        ),
        [creator]
      );
    });
    console.log("  [PASS] $ATLAS minted (1M cap, Mint=None), 800 $DCLONE locked, 200 $DCLONE burned");

    // ------------------------------------------------------------------
    // TEST 4: Atomic One-Tx USDC -> $DCLONE -> $ATLAS Buy + Pass Gate + Sell
    // ------------------------------------------------------------------
    console.log("\n5. Testing Atomic One-Tx USDC -> $DCLONE -> $ATLAS Purchase & Pass Unlock...");
    const buyerAtlasAta = await createAssociatedTokenAccountIdempotent(
      conn,
      buyer,
      atlasPdas.cloneMint,
      buyer.publicKey
    );

    const stableVaultBal = (await getAccount(conn, stableVault)).amount;
    const stableDcloneBal = (await getAccount(conn, stableDcloneVault)).amount;
    const usdcSpend = 200n * USDC_UNIT;
    const quotedDclone = quoteStableToDclone(usdcSpend, stableVaultBal, stableDcloneBal, 30);
    const quotedAtlas = quoteBuyClone(
      quotedDclone,
      (await getAccount(conn, atlasPdas.dcloneVault)).amount,
      (await getAccount(conn, atlasPdas.cloneVault)).amount,
      DEFAULT_TRADE_FEE_BPS
    );

    // Single atomic transaction: USDC -> $DCLONE -> $ATLAS!
    const atomicTx = new Transaction()
      .add(
        buildSwapStableForDcloneIx({
          programId,
          user: buyer.publicKey,
          dcloneMint,
          stableMint: usdcMint,
          userStableAta: buyerUsdcAta,
          userDcloneAta: buyerDcloneAta,
          amountInStable: usdcSpend,
          minOutDclone: quotedDclone,
        })
      )
      .add(
        buildBuyCloneTokenIx({
          programId,
          buyer: buyer.publicKey,
          dcloneMint,
          cloneIdHash: atlasHash,
          buyerDcloneAta,
          buyerCloneAta: buyerAtlasAta,
          amountInDclone: quotedDclone,
          minOutClone: quotedAtlas.cloneOut,
        })
      );
    await sendTx(conn, atomicTx, [buyer]);

    const buyerAtlasBal = (await getAccount(conn, buyerAtlasAta)).amount;
    assert.equal(buyerAtlasBal, quotedAtlas.cloneOut);
    assert.ok(buyerAtlasBal >= accessThreshold, "Buyer MUST unlock token-gated Access Pass");

    // Sell 25% back to verify SellCloneToken + 1% fee & burn
    const sellQty = buyerAtlasBal / 4n;
    const supplyBeforeSell = (await getMint(conn, dcloneMint)).supply;
    await sendTx(
      conn,
      new Transaction().add(
        buildSellCloneTokenIx({
          programId,
          seller: buyer.publicKey,
          dcloneMint,
          cloneIdHash: atlasHash,
          sellerCloneAta: buyerAtlasAta,
          sellerDcloneAta: buyerDcloneAta,
          amountInClone: sellQty,
          minOutDclone: 1n,
        })
      ),
      [buyer]
    );
    const supplyAfterSell = (await getMint(conn, dcloneMint)).supply;
    assert.ok(supplyAfterSell < supplyBeforeSell, "Sell trade fee must burn $DCLONE");
    console.log(
      `  [PASS] Atomic USDC -> $ATLAS succeeded (bought ${formatUnits(buyerAtlasBal, 8)} $ATLAS, Pass UNLOCKED)`
    );

    // ------------------------------------------------------------------
    // TEST 5: AI Model Usage Consumption (70% Creator / 20% Clone Burn / 10% $DCLONE Burn)
    // ------------------------------------------------------------------
    console.log("\n6. Testing AI Model Usage Consumption (Double Burn + Creator Revenue)...");
    const dcloneSupplyPreUsage = (await getMint(conn, dcloneMint)).supply;
    const atlasSupplyPreUsage = (await getMint(conn, atlasPdas.cloneMint)).supply;
    const feeVaultPreUsage = (await getAccount(conn, atlasPdas.creatorFeeVault)).amount;

    const usagePay = 100n * DCLONE_UNIT;
    await sendTx(
      conn,
      new Transaction().add(
        buildPayForUsageIx({
          programId,
          payer: buyer.publicKey,
          dcloneMint,
          cloneIdHash: atlasHash,
          payerDcloneAta: buyerDcloneAta,
          amountDclone: usagePay,
        })
      ),
      [buyer]
    );

    const dcloneSupplyPostUsage = (await getMint(conn, dcloneMint)).supply;
    const atlasSupplyPostUsage = (await getMint(conn, atlasPdas.cloneMint)).supply;
    const feeVaultPostUsage = (await getAccount(conn, atlasPdas.creatorFeeVault)).amount;

    assert.equal(dcloneSupplyPreUsage - dcloneSupplyPostUsage, 10n * DCLONE_UNIT, "10% $DCLONE burned");
    assert.ok(atlasSupplyPostUsage < atlasSupplyPreUsage, "20% bought back & burned $ATLAS");
    assert.equal(feeVaultPostUsage - feeVaultPreUsage, 70n * DCLONE_UNIT, "70% creator revenue");

    // Unauthorized attacker cannot claim creator fees
    const attackerDcloneAta = await createAssociatedTokenAccountIdempotent(
      conn,
      attacker,
      dcloneMint,
      attacker.publicKey
    );
    await expectFail("Attacker cannot steal creator fees", async () => {
      await sendTx(
        conn,
        new Transaction().add(
          buildClaimCreatorFeesIx({
            programId,
            creator: attacker.publicKey,
            dcloneMint,
            cloneIdHash: atlasHash,
            creatorDcloneAta: attackerDcloneAta,
          })
        ),
        [attacker]
      );
    });

    // Authorized creator claims accumulated fees
    const creatorPreClaim = (await getAccount(conn, creatorDcloneAta)).amount;
    await sendTx(
      conn,
      new Transaction().add(
        buildClaimCreatorFeesIx({
          programId,
          creator: creator.publicKey,
          dcloneMint,
          cloneIdHash: atlasHash,
          creatorDcloneAta,
        })
      ),
      [creator]
    );
    const creatorPostClaim = (await getAccount(conn, creatorDcloneAta)).amount;
    assert.equal(creatorPostClaim - creatorPreClaim, feeVaultPostUsage);
    assert.equal((await getAccount(conn, atlasPdas.creatorFeeVault)).amount, 0n);
    console.log(
      `  [PASS] AI Usage burned 10 $DCLONE + ${formatUnits(atlasSupplyPreUsage - atlasSupplyPostUsage, 8)} $ATLAS, creator claimed ${formatUnits(feeVaultPostUsage, 8)} $DCLONE`
    );

    // ------------------------------------------------------------------
    // TEST 6: Live On-Chain BTC Halving Transition + Hard Supply Floor Stress Test
    // ------------------------------------------------------------------
    console.log("\n7. Testing Live On-Chain Halving Transitions & Hard Supply Floor (Anti-Exhaustion)...");
    const stressMint = await createMint(conn, authority, authority.publicKey, null, DCLONE_DECIMALS);
    const authStressAta = await createAssociatedTokenAccountIdempotent(
      conn,
      authority,
      stressMint,
      authority.publicKey
    );
    await mintTo(conn, authority, stressMint, authStressAta, authority, DCLONE_GENESIS_SUPPLY);
    await setAuthority(conn, authority, stressMint, authority, AuthorityType.MintTokens, null);

    // Set floor just 350 $DCLONE below genesis supply so Clone #1 hits the floor LIVE!
    const stressFloor = DCLONE_GENESIS_SUPPLY - 350n * DCLONE_UNIT;
    await sendTx(
      conn,
      new Transaction().add(
        buildInitializeProtocolIx({
          programId,
          authority: authority.publicKey,
          dcloneMint: stressMint,
          initialCreateCost: 1_000n * DCLONE_UNIT,
          halvingInterval: 2n, // Halve every 2 clones!
          createBurnBps: 2_000, // 20%
          tradeFeeBps: 100,
          dcloneMinSupplyFloor: stressFloor,
          cloneTokenSupply: DEFAULT_CLONE_SUPPLY,
          cloneMinSupplyFloor: DEFAULT_CLONE_MIN_FLOOR,
        })
      ),
      [authority]
    );

    const [stressProtoPda] = deriveProtocolPda(programId, stressMint);

    // Clone #0 (Epoch 0): cost 1000 -> burn 200, lock 800
    const h0 = await hashCloneId("stress-0");
    await sendTx(
      conn,
      new Transaction().add(
        buildCreateCloneTokenIx({
          programId,
          creator: authority.publicKey,
          dcloneMint: stressMint,
          creatorDcloneAta: authStressAta,
          cloneIdHash: h0,
          name: "Stress 0",
          symbol: "S0",
          uri: "",
          accessThreshold: 1n,
        })
      ),
      [authority]
    );
    assert.equal((await getMint(conn, stressMint)).supply, DCLONE_GENESIS_SUPPLY - 200n * DCLONE_UNIT);

    // Clone #1 (Epoch 0): cost 1000 -> requested burn 200.
    // Above 10% threshold = 150 full burn; remaining 50 crosses into Satoshi Asymptotic Tail -> 100x brake = 0.5 burn!
    // Total burned = 150.5 $DCLONE, locked = 849.5 $DCLONE!
    const h1 = await hashCloneId("stress-1");
    await sendTx(
      conn,
      new Transaction().add(
        buildCreateCloneTokenIx({
          programId,
          creator: authority.publicKey,
          dcloneMint: stressMint,
          creatorDcloneAta: authStressAta,
          cloneIdHash: h1,
          name: "Stress 1",
          symbol: "S1",
          uri: "",
          accessThreshold: 1n,
        })
      ),
      [authority]
    );
    const c1Pool = decodeClonePool(
      (await conn.getAccountInfo(deriveClonePoolPdas(programId, stressProtoPda, h1).clonePool))!.data
    );
    assert.equal(c1Pool.dcloneBurnedAtCreation, 150_50000000n, "150 above threshold + 0.5 (100x tail brake)");
    assert.equal(c1Pool.dcloneLockedAtCreation, 849_50000000n);
    const supplyAfterC1 = (await getMint(conn, stressMint)).supply;
    assert.equal(supplyAfterC1, stressFloor - 50000000n);

    // Clone #2 (Epoch 1 -> HALVED to 500 $DCLONE!): inside Satoshi Asymptotic Tail -> burns <= 1% (100x slower!), STILL > 0 (never dead-stops)!
    const h2 = await hashCloneId("stress-2");
    await sendTx(
      conn,
      new Transaction().add(
        buildCreateCloneTokenIx({
          programId,
          creator: authority.publicKey,
          dcloneMint: stressMint,
          creatorDcloneAta: authStressAta,
          cloneIdHash: h2,
          name: "Stress 2",
          symbol: "S2",
          uri: "",
          accessThreshold: 1n,
        })
      ),
      [authority]
    );
    const c2Pool = decodeClonePool(
      (await conn.getAccountInfo(deriveClonePoolPdas(programId, stressProtoPda, h2).clonePool))!.data
    );
    assert.ok(c2Pool.dcloneBurnedAtCreation > 0n && c2Pool.dcloneBurnedAtCreation <= 1_00000000n, "Asymptotic tail burns >0 and <=1% (100x slower)");
    assert.equal(c2Pool.dcloneBurnedAtCreation + c2Pool.dcloneLockedAtCreation, 500n * DCLONE_UNIT, "Epoch 1 total cost MUST halve to 500!");

    // Clone #3 (Epoch 1 -> 500) & Clone #4 (Epoch 2 -> HALVED again to 250!)
    const h3 = await hashCloneId("stress-3");
    const h4 = await hashCloneId("stress-4");
    for (const [h, sym] of [
      [h3, "S3"],
      [h4, "S4"],
    ] as const) {
      await sendTx(
        conn,
        new Transaction().add(
          buildCreateCloneTokenIx({
            programId,
            creator: authority.publicKey,
            dcloneMint: stressMint,
            creatorDcloneAta: authStressAta,
            cloneIdHash: h,
            name: `Stress ${sym}`,
            symbol: sym,
            uri: "",
            accessThreshold: 1n,
          })
        ),
        [authority]
      );
    }
    const c4Pool = decodeClonePool(
      (await conn.getAccountInfo(deriveClonePoolPdas(programId, stressProtoPda, h4).clonePool))!.data
    );
    assert.equal(c4Pool.dcloneBurnedAtCreation + c4Pool.dcloneLockedAtCreation, 250n * DCLONE_UNIT, "Epoch 2 total cost MUST halve to 250!");

    // PayForUsage inside Satoshi Asymptotic Tail: burns ~0.1 $DCLONE (100x brake!) instead of 10, redirecting 99%+ (~9.9) to creator/relay loop!
    const c2Pdas = deriveClonePoolPdas(programId, stressProtoPda, h2);
    const supplyBeforeTailUsage = (await getMint(conn, stressMint)).supply;
    await sendTx(
      conn,
      new Transaction().add(
        buildPayForUsageIx({
          programId,
          payer: authority.publicKey,
          dcloneMint: stressMint,
          cloneIdHash: h2,
          payerDcloneAta: authStressAta,
          amountDclone: 100n * DCLONE_UNIT,
        })
      ),
      [authority]
    );
    const supplyAfterTailUsage = (await getMint(conn, stressMint)).supply;
    const tailUsageBurned = supplyBeforeTailUsage - supplyAfterTailUsage;
    assert.ok(tailUsageBurned > 0n && tailUsageBurned <= 10_000_000n, "Usage tail burn >0 and <=0.1 DCLONE (100x brake)");
    const c2FeeVault = (await getAccount(conn, c2Pdas.creatorFeeVault)).amount;
    assert.equal(c2FeeVault, 80n * DCLONE_UNIT - tailUsageBurned, "99%+ of tail burn cleanly redirected to creator/relay circulation loop!");

    console.log(
      `  [PASS] Live Halving (1000 -> 500 -> 250) & Satoshi Asymptotic Tail (100x brake: ${formatUnits(tailUsageBurned, 8)} burned, ${formatUnits(c2FeeVault, 8)} to relay/creator) verified!`
    );

    // ------------------------------------------------------------------
    // TEST 7: BTC 4-Year Halving Lock Vault + Hardware Wallet Handoff
    // ------------------------------------------------------------------
    console.log("\n8. Testing BTC-Style Halving Lock Vault & Hardware Wallet Handoff...");
    const hwWallet = Keypair.generate();
    await airdrop(conn, hwWallet.publicKey, 2);
    const hwDcloneAta = await createAssociatedTokenAccountIdempotent(
      conn,
      hwWallet,
      dcloneMint,
      hwWallet.publicKey
    );

    const vaultHash = await hashCloneId("btc-reserve-vault-v1");
    const lockedAmount = 10_500_000n * DCLONE_UNIT; // 50% of 21M supply!
    await sendTx(
      conn,
      new Transaction().add(
        buildInitializeHalvingVaultIx({
          programId,
          funder: authority.publicKey,
          dcloneMint,
          beneficiary: authority.publicKey,
          funderDcloneAta: authDcloneAta,
          vaultIdHash: vaultHash,
          totalLocked: lockedAmount,
          epochDurationSecs: 4n, // 4s test epoch to verify real time-gated release
        })
      ),
      [authority]
    );
    const hvPdas = deriveHalvingVaultPdas(programId, protocolPda, vaultHash);
    assert.equal((await getAccount(conn, hvPdas.tokenVault)).amount, lockedAmount);

    // Attacker cannot claim or hijack beneficiary
    await expectFail("Attacker cannot hijack HalvingVault beneficiary", async () => {
      await sendTx(
        conn,
        new Transaction().add(
          buildTransferHalvingBeneficiaryIx({
            programId,
            currentBeneficiary: attacker.publicKey,
            newBeneficiary: attacker.publicKey,
            dcloneMint,
            vaultIdHash: vaultHash,
          })
        ),
        [attacker]
      );
    });

    // Hand off beneficiary to Mark's Hardware Wallet (does NOT unlock early!)
    await sendTx(
      conn,
      new Transaction().add(
        buildTransferHalvingBeneficiaryIx({
          programId,
          currentBeneficiary: authority.publicKey,
          newBeneficiary: hwWallet.publicKey,
          dcloneMint,
          vaultIdHash: vaultHash,
        })
      ),
      [authority]
    );
    const hvState = decodeHalvingVault((await conn.getAccountInfo(hvPdas.halvingVault))!.data);
    assert.equal(hvState.beneficiary.toBase58(), hwWallet.publicKey.toBase58());

    // Wait 2 seconds -> Hardware Wallet claims only the linear BTC-halving vested slice!
    await sleep(2200);
    await sendTx(
      conn,
      new Transaction().add(
        buildClaimHalvingReleaseIx({
          programId,
          beneficiary: hwWallet.publicKey,
          dcloneMint,
          vaultIdHash: vaultHash,
          beneficiaryDcloneAta: hwDcloneAta,
        })
      ),
      [hwWallet]
    );
    const hwClaimed = (await getAccount(conn, hwDcloneAta)).amount;
    assert.ok(hwClaimed > 0n && hwClaimed < lockedAmount, "Only vested BTC-halving slice released");
    console.log(
      `  [PASS] 10.5M $DCLONE locked in HalvingVault PDA, beneficiary handed off to hardware wallet, vested slice ${formatUnits(hwClaimed, 8)} released on schedule`
    );

    console.log("\n==============================================================");
    console.log("ALL LOCAL SOLANA VALIDATOR INTEGRATION TESTS PASSED 100%!");
    console.log("==============================================================");
  } finally {
    cleanup();
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
