import fs from "node:fs";
import path from "node:path";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SYSVAR_CLOCK_PUBKEY,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";

/**
 * In-Place Paced BPF Upgradeable Loader Upgrader for Live Solana Devnet
 *
 * Upgrades `FjDJW2xvZXZik5hqu4YN6sXeY91XNWCXXF1q3mfPx273` to the latest SBPF v3 bytecode
 * (v1.4 Satoshi Asymptotic Final-10% Tail) while preserving all existing protocol/vault PDAs
 * and automatically reclaiming the temporary buffer rent back to the deployer.
 */
const ROOT = path.resolve(import.meta.dirname, "..");
const DEPLOYER_KEY_PATH = path.join(ROOT, ".keys", "devnet-deployer.json");
const PROGRAM_SO = path.join(ROOT, "target", "deploy", "deepclone_factory.so");
const MANIFEST_PATH = path.join(ROOT, "web", "src", "config", "devnet-deployment.json");
const MYDEEPCLONE_CONFIG_PATH = path.resolve(
  ROOT,
  "../deepclone-v2/website/src/solana-protocol-config.json"
);

const BPF_LOADER_UPGRADEABLE_ID = new PublicKey(
  "BPFLoaderUpgradeab1e11111111111111111111111"
);
const BUFFER_HEADER_SIZE = 37;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function encodeU32(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n, 0);
  return b;
}

async function sendTx(conn: Connection, tx: Transaction, signers: Keypair[]): Promise<string> {
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      tx.recentBlockhash = blockhash;
      tx.feePayer = signers[0].publicKey;
      tx.signatures = [];
      tx.sign(...signers);
      const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
      await conn.confirmTransaction(
        { signature: sig, blockhash, lastValidBlockHeight },
        "confirmed"
      );
      return sig;
    } catch (err: any) {
      const msg = String(err?.message || err);
      if (attempt < 6 && (msg.includes("429") || msg.includes("Too Many") || msg.includes("block height"))) {
        await sleep(1600 * attempt);
        continue;
      }
      throw err;
    }
  }
  throw new Error("sendTx failed after retries");
}

async function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  const deployer = Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(fs.readFileSync(DEPLOYER_KEY_PATH, "utf8")))
  );
  const programId = new PublicKey(manifest.programId);
  const elfBytes = fs.readFileSync(PROGRAM_SO);
  const conn = new Connection(manifest.rpcUrl, "confirmed");

  const startSol = (await conn.getBalance(deployer.publicKey)) / LAMPORTS_PER_SOL;
  console.log(`Upgrading Program ${programId.toBase58()} on ${manifest.network} (${elfBytes.length} bytes)...`);
  console.log(`Deployer ${deployer.publicKey.toBase58()} balance: ${startSol.toFixed(4)} SOL`);

  // 1. Derive ProgramData PDA
  const [programDataPda] = PublicKey.findProgramAddressSync(
    [programId.toBuffer()],
    BPF_LOADER_UPGRADEABLE_ID
  );
  const pdInfo = await conn.getAccountInfo(programDataPda);
  if (!pdInfo) throw new Error(`ProgramData PDA not found: ${programDataPda.toBase58()}`);
  const currentMaxElf = pdInfo.data.length - 45;
  console.log(`ProgramData ${programDataPda.toBase58()} capacity=${currentMaxElf} bytes, new ELF=${elfBytes.length} bytes`);

  // Extend ProgramData if new ELF grew beyond existing capacity
  if (elfBytes.length > currentMaxElf) {
    const extraBytes = elfBytes.length - currentMaxElf + 16_384;
    console.log(`Extending ProgramData by ${extraBytes} bytes...`);
    const extendIx = new TransactionInstruction({
      programId: BPF_LOADER_UPGRADEABLE_ID,
      keys: [
        { pubkey: programDataPda, isSigner: false, isWritable: true },
        { pubkey: programId, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: deployer.publicKey, isSigner: true, isWritable: true },
      ],
      data: Buffer.concat([encodeU32(6), encodeU32(extraBytes)]), // ExtendProgram
    });
    await sendTx(conn, new Transaction().add(extendIx), [deployer]);
  }

  // 2. Create & initialize temporary BPF buffer
  const bufferKeypair = Keypair.generate();
  const bufferLen = BUFFER_HEADER_SIZE + elfBytes.length;
  const bufferRent = await conn.getMinimumBalanceForRentExemption(bufferLen);
  console.log(
    `Creating buffer ${bufferKeypair.publicKey.toBase58()} (rent ${(bufferRent / LAMPORTS_PER_SOL).toFixed(4)} SOL, auto-refunded on Upgrade)...`
  );

  const initBufTx = new Transaction()
    .add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }))
    .add(
      SystemProgram.createAccount({
        fromPubkey: deployer.publicKey,
        newAccountPubkey: bufferKeypair.publicKey,
        lamports: bufferRent,
        space: bufferLen,
        programId: BPF_LOADER_UPGRADEABLE_ID,
      })
    )
    .add(
      new TransactionInstruction({
        programId: BPF_LOADER_UPGRADEABLE_ID,
        keys: [
          { pubkey: bufferKeypair.publicKey, isSigner: false, isWritable: true },
          { pubkey: deployer.publicKey, isSigner: false, isWritable: false },
        ],
        data: encodeU32(0), // InitializeBuffer
      })
    );
  await sendTx(conn, initBufTx, [deployer, bufferKeypair]);

  // 3. Paced chunk upload (3 chunks/batch + 650ms sleep)
  const chunkSize = 900;
  const chunks: Array<{ offset: number; slice: Buffer }> = [];
  for (let offset = 0; offset < elfBytes.length; offset += chunkSize) {
    chunks.push({ offset, slice: elfBytes.subarray(offset, offset + chunkSize) });
  }
  console.log(`Uploading ${chunks.length} chunks to Devnet buffer...`);

  const batchSize = 3;
  let { blockhash } = await conn.getLatestBlockhash("confirmed");
  let blockhashAt = Date.now();
  let done = 0;

  for (let i = 0; i < chunks.length; i += batchSize) {
    if (Date.now() - blockhashAt > 18_000) {
      ({ blockhash } = await conn.getLatestBlockhash("confirmed"));
      blockhashAt = Date.now();
    }
    const batch = chunks.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async ({ offset, slice }) => {
        const data = Buffer.concat([
          encodeU32(1), // Write
          encodeU32(offset),
          encodeU32(slice.length),
          Buffer.alloc(4),
          slice,
        ]);
        const ix = new TransactionInstruction({
          programId: BPF_LOADER_UPGRADEABLE_ID,
          keys: [
            { pubkey: bufferKeypair.publicKey, isSigner: false, isWritable: true },
            { pubkey: deployer.publicKey, isSigner: true, isWritable: false },
          ],
          data,
        });
        for (let attempt = 1; attempt <= 5; attempt++) {
          try {
            const tx = new Transaction()
              .add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 15_000 }))
              .add(ix);
            tx.recentBlockhash = blockhash;
            tx.feePayer = deployer.publicKey;
            tx.sign(deployer);
            await conn.sendRawTransaction(tx.serialize(), { skipPreflight: true });
            return;
          } catch {
            await sleep(900 * attempt);
            ({ blockhash } = await conn.getLatestBlockhash("confirmed"));
            blockhashAt = Date.now();
          }
        }
      })
    );
    done += batch.length;
    if (done % 60 === 0 || done === chunks.length) {
      console.log(`  Progress: ${done}/${chunks.length} chunks...`);
    }
    await sleep(650);
  }

  // 4. Byte-for-byte integrity verification & repair pass
  await sleep(2500);
  for (let round = 1; round <= 4; round++) {
    const bufAcc = await conn.getAccountInfo(bufferKeypair.publicKey, "confirmed");
    if (!bufAcc) throw new Error("Buffer account disappeared");
    const onChainElf = bufAcc.data.subarray(BUFFER_HEADER_SIZE, BUFFER_HEADER_SIZE + elfBytes.length);
    const missing: Array<{ offset: number; slice: Buffer }> = [];
    for (const c of chunks) {
      const actual = onChainElf.subarray(c.offset, c.offset + c.slice.length);
      if (!actual.equals(c.slice)) missing.push(c);
    }
    if (missing.length === 0) {
      console.log(`  ✓ Buffer verified 100% byte-identical (${elfBytes.length} bytes)!`);
      break;
    }
    console.log(`  Repairing ${missing.length} chunks (round ${round})...`);
    for (const { offset, slice } of missing) {
      const data = Buffer.concat([
        encodeU32(1),
        encodeU32(offset),
        encodeU32(slice.length),
        Buffer.alloc(4),
        slice,
      ]);
      const ix = new TransactionInstruction({
        programId: BPF_LOADER_UPGRADEABLE_ID,
        keys: [
          { pubkey: bufferKeypair.publicKey, isSigner: false, isWritable: true },
          { pubkey: deployer.publicKey, isSigner: true, isWritable: false },
        ],
        data,
      });
      await sendTx(conn, new Transaction().add(ix), [deployer]);
      await sleep(300);
    }
    await sleep(1500);
  }

  // 5. Execute BPFLoaderUpgradeable::Upgrade (opcode 3) — atomically swaps bytecode & refunds buffer rent!
  console.log("Executing BPFLoaderUpgradeable::Upgrade...");
  const upgradeIx = new TransactionInstruction({
    programId: BPF_LOADER_UPGRADEABLE_ID,
    keys: [
      { pubkey: programDataPda, isSigner: false, isWritable: true },
      { pubkey: programId, isSigner: false, isWritable: true },
      { pubkey: bufferKeypair.publicKey, isSigner: false, isWritable: true },
      { pubkey: deployer.publicKey, isSigner: false, isWritable: true }, // spill (receives refunded buffer rent!)
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: deployer.publicKey, isSigner: true, isWritable: false }, // upgrade authority
    ],
    data: encodeU32(3), // Upgrade
  });
  const upgradeSig = await sendTx(
    conn,
    new Transaction()
      .add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }))
      .add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 25_000 }))
      .add(upgradeIx),
    [deployer]
  );

  const endSol = (await conn.getBalance(deployer.publicKey)) / LAMPORTS_PER_SOL;
  console.log(`✓ PROGRAM UPGRADED LIVE ON DEVNET!`);
  console.log(`  TX: https://solscan.io/tx/${upgradeSig}?cluster=devnet`);
  console.log(`  Deployer balance after rent refund: ${endSol.toFixed(4)} SOL`);

  // Record upgrade signature cleanly in both manifests
  manifest.contractVersion = "v1.4-satoshi-asymptotic-tail";
  manifest.transactions = {
    ...(manifest.transactions || {}),
    upgradeProgramV14: upgradeSig,
  };
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n");

  if (fs.existsSync(MYDEEPCLONE_CONFIG_PATH)) {
    const siteCfg = JSON.parse(fs.readFileSync(MYDEEPCLONE_CONFIG_PATH, "utf8"));
    siteCfg.contractVersion = "v1.4-satoshi-asymptotic-tail";
    siteCfg.upgradeProgramV14Tx = upgradeSig;
    fs.writeFileSync(MYDEEPCLONE_CONFIG_PATH, JSON.stringify(siteCfg, null, 2) + "\n");
  }
}

main().catch((err) => {
  console.error("UPGRADE FAILED:", err);
  process.exit(1);
});
