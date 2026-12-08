import fs from "node:fs";
import path from "node:path";
import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotent,
  createTransferInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { DCLONE_DECIMALS, formatUnits, parseUnits } from "../sdk/src/index.js";

/**
 * Wave-1 Opt-In Self-Serve GitHub Trial Pool CLI (`npm run airdrop:friends`)
 *
 * - Wave-1 Hard Cap: 0.05% of total 21,000,000 supply = 10,500 $DCLONE
 * - Default Per-User Allocation: 1.00 $DCLONE (100,000,000 cSat ≈ 50 AI conversations)
 * - Strictly opt-in with transparent Solscan receipts & local cap tracking (.keys/wave1-claims.json)
 *
 * Usage:
 *   npm run airdrop:friends -- --to <SOLANA_PUBKEY> --dry-run
 *   npm run airdrop:friends -- --to <ADDR1>,<ADDR2> --amount 1
 */
const ROOT = path.resolve(import.meta.dirname, "..");
const MANIFEST_PATH = path.join(ROOT, "web", "src", "config", "devnet-deployment.json");
const DEPLOYER_KEY_PATH = path.join(ROOT, ".keys", "devnet-deployer.json");
const LEDGER_PATH = path.join(ROOT, ".keys", "wave1-claims.json");

const WAVE1_CAP_DCLONE = "10500"; // Exact 0.05% of 21,000,000 $DCLONE
const DEFAULT_AMOUNT_DCLONE = "1"; // 1.00 $DCLONE = 100,000,000 cSat ≈ 50 conversations

function argVal(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

function loadWave1Ledger(): { totalDispatchedRaw: string; claims: Array<Record<string, string>> } {
  if (!fs.existsSync(LEDGER_PATH)) {
    return { totalDispatchedRaw: "0", claims: [] };
  }
  return JSON.parse(fs.readFileSync(LEDGER_PATH, "utf8"));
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

async function main() {
  const toArg = argVal("--to");
  const amountArg = argVal("--amount") || DEFAULT_AMOUNT_DCLONE;
  const dryRun = process.argv.includes("--dry-run");
  if (!toArg) {
    console.log(
      "Usage: npm run airdrop:friends -- --to <PUBKEY[,PUBKEY2,...]> [--amount 1] [--dry-run]"
    );
    console.log("  Defaults to 1 $DCLONE (≈ 50 conversations) · Wave-1 Hard Cap: 10,500 $DCLONE (0.05%)");
    process.exit(1);
  }

  const recipients = toArg
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((addr) => new PublicKey(addr));

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  const deployer = Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(fs.readFileSync(DEPLOYER_KEY_PATH, "utf8")))
  );
  const conn = new Connection(manifest.rpcUrl, "confirmed");
  const dcloneMint = new PublicKey(manifest.dcloneMint);
  const srcAta = dryRun
    ? getAssociatedTokenAddressSync(dcloneMint, deployer.publicKey)
    : await createAssociatedTokenAccountIdempotent(
        conn,
        deployer,
        dcloneMint,
        deployer.publicKey
      );

  const perUserRaw = parseUnits(amountArg, DCLONE_DECIMALS);
  const totalNeeded = perUserRaw * BigInt(recipients.length);
  const wave1CapRaw = parseUnits(WAVE1_CAP_DCLONE, DCLONE_DECIMALS);
  const ledger = loadWave1Ledger();
  const alreadyDispatched = BigInt(ledger.totalDispatchedRaw || "0");

  if (alreadyDispatched + totalNeeded > wave1CapRaw) {
    throw new Error(
      `Wave-1 0.05% cap exceeded: already dispatched ${formatUnits(alreadyDispatched, 8)}, requested ${formatUnits(totalNeeded, 8)}, cap ${WAVE1_CAP_DCLONE} $DCLONE`
    );
  }

  const available = (await getAccount(conn, srcAta)).amount;
  if (totalNeeded > available) {
    throw new Error(
      `Insufficient reserve: need ${formatUnits(totalNeeded, 8)}, available ${formatUnits(available, 8)} $DCLONE`
    );
  }

  if (dryRun) {
    console.log(
      `[DRY-RUN] Wave-1 GitHub Pool (0.05% Cap = ${WAVE1_CAP_DCLONE} $DCLONE): ${formatUnits(alreadyDispatched, 8)} used, ${formatUnits(wave1CapRaw - alreadyDispatched, 8)} remaining.`
    );
    console.log(
      `[DRY-RUN] Verified ${manifest.network} reserve (${formatUnits(available, 8)} $DCLONE available).`
    );
    console.log(
      `[DRY-RUN] Ready to send ${formatUnits(perUserRaw, 8)} $DCLONE (≈ 50 conversations) each to:`
    );
    for (const recipient of recipients) {
      console.log(`  • ${recipient.toBase58()}`);
    }
    return;
  }

  console.log(
    `Dispatching Wave-1 trial pack (${formatUnits(perUserRaw, 8)} $DCLONE ≈ 50 chats each) to ${recipients.length} recipient(s) on ${manifest.network}...`
  );
  let dispatched = alreadyDispatched;
  for (const recipient of recipients) {
    const destAta = await createAssociatedTokenAccountIdempotent(
      conn,
      deployer,
      dcloneMint,
      recipient
    );
    const sig = await sendTx(
      conn,
      new Transaction().add(
        createTransferInstruction(srcAta, destAta, deployer.publicKey, perUserRaw)
      ),
      [deployer]
    );
    dispatched += perUserRaw;
    ledger.claims.push({
      recipient: recipient.toBase58(),
      amountRaw: perUserRaw.toString(),
      tx: sig,
      timestamp: new Date().toISOString(),
    });
    ledger.totalDispatchedRaw = dispatched.toString();
    fs.writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2) + "\n");
    console.log(
      `  ✓ Sent ${formatUnits(perUserRaw, 8)} $DCLONE -> ${recipient.toBase58()} | https://solscan.io/tx/${sig}?cluster=${manifest.network}`
    );
  }
}

main().catch((err) => {
  console.error("AIRDROP FAILED:", err);
  process.exit(1);
});
