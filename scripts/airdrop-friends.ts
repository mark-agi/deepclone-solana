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
 * Early Airdrop & Friend Drop CLI (`npm run airdrop:friends`)
 *
 * Sends `$DCLONE` from the Early Airdrop Reserve (`deployer`) to early friends,
 * creators, or daily-claim verified compliant users with transparent Solscan receipts.
 *
 * Usage:
 *   npm run airdrop:friends -- --to <SOLANA_PUBKEY> --amount 50 --dry-run
 *   npm run airdrop:friends -- --to <ADDR1>,<ADDR2> --amount 50
 */
const ROOT = path.resolve(import.meta.dirname, "..");
const MANIFEST_PATH = path.join(ROOT, "web", "src", "config", "devnet-deployment.json");
const DEPLOYER_KEY_PATH = path.join(ROOT, ".keys", "devnet-deployer.json");

function argVal(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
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
  const amountArg = argVal("--amount") || "50";
  const dryRun = process.argv.includes("--dry-run");
  if (!toArg) {
    console.log("Usage: npm run airdrop:friends -- --to <PUBKEY[,PUBKEY2,...]> --amount <DCLONE> [--dry-run]");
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
  const available = (await getAccount(conn, srcAta)).amount;
  if (totalNeeded > available) {
    throw new Error(
      `Insufficient airdrop reserve: need ${formatUnits(totalNeeded, 8)}, available ${formatUnits(available, 8)} $DCLONE`
    );
  }

  if (dryRun) {
    console.log(
      `[DRY-RUN] Verified ${manifest.network} reserve (${formatUnits(available, 8)} $DCLONE available).`
    );
    console.log(
      `[DRY-RUN] Ready to send ${formatUnits(perUserRaw, 8)} $DCLONE each (total ${formatUnits(totalNeeded, 8)} $DCLONE) to:`
    );
    for (const recipient of recipients) {
      console.log(`  • ${recipient.toBase58()}`);
    }
    return;
  }

  console.log(
    `Airdropping ${formatUnits(perUserRaw, 8)} $DCLONE each to ${recipients.length} recipient(s) on ${manifest.network}...`
  );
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
    console.log(
      `  ✓ Sent ${formatUnits(perUserRaw, 8)} $DCLONE -> ${recipient.toBase58()} | https://solscan.io/tx/${sig}?cluster=${manifest.network}`
    );
  }
}

main().catch((err) => {
  console.error("AIRDROP FAILED:", err);
  process.exit(1);
});
