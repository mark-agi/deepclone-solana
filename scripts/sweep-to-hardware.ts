import fs from "node:fs";
import path from "node:path";
import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotent,
  createTransferInstruction,
  getAccount,
} from "@solana/spl-token";
import {
  DCLONE_DECIMALS,
  buildTransferHalvingBeneficiaryIx,
  formatUnits,
  hashCloneId,
  parseUnits,
} from "../sdk/src/index.js";

/**
 * Hardware Wallet Sweep & BTC HalvingVault Beneficiary Handoff Tool
 *
 * Usage:
 *   npm run sweep:hardware -- --to <HARDWARE_WALLET_SOLANA_ADDRESS> --amount 8000000 --handoff-vault
 *
 * Options:
 *   --to <PUBKEY>         Destination hardware wallet Solana address (e.g. Ledger / Keystone)
 *   --amount <DCLONE>     Amount of $DCLONE to sweep (or "all" to sweep entire balance)
 *   --handoff-vault       Also transfer the 10.5M BTC HalvingVault beneficiary to --to (lock stays immutable!)
 *   --network <net>       "devnet" (default) or "localnet"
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
  const toStr = argVal("--to");
  const amountStr = argVal("--amount") || "all";
  const handoffVault = process.argv.includes("--handoff-vault");

  if (!toStr) {
    console.log(
      "Usage: npm run sweep:hardware -- --to <HARDWARE_WALLET_PUBKEY> [--amount 8000000|all] [--handoff-vault]"
    );
    process.exit(1);
  }
  const destPubkey = new PublicKey(toStr);

  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error(`Deployment manifest not found at ${MANIFEST_PATH}`);
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  if (!fs.existsSync(DEPLOYER_KEY_PATH)) {
    throw new Error(`Genesis keypair not found at ${DEPLOYER_KEY_PATH}`);
  }

  const deployer = Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(fs.readFileSync(DEPLOYER_KEY_PATH, "utf8")))
  );
  const conn = new Connection(manifest.rpcUrl, "confirmed");
  const programId = new PublicKey(manifest.programId);
  const dcloneMint = new PublicKey(manifest.dcloneMint);

  const srcAta = await createAssociatedTokenAccountIdempotent(
    conn,
    deployer,
    dcloneMint,
    deployer.publicKey
  );
  const srcAcc = await getAccount(conn, srcAta);
  const available = srcAcc.amount;
  const sweepAmount =
    amountStr.toLowerCase() === "all" ? available : parseUnits(amountStr, DCLONE_DECIMALS);

  if (sweepAmount <= 0n || sweepAmount > available) {
    throw new Error(
      `Invalid sweep amount ${formatUnits(sweepAmount, 8)} (available: ${formatUnits(available, 8)} $DCLONE)`
    );
  }

  const destAta = await createAssociatedTokenAccountIdempotent(
    conn,
    deployer,
    dcloneMint,
    destPubkey
  );

  const tx = new Transaction().add(
    createTransferInstruction(srcAta, destAta, deployer.publicKey, sweepAmount)
  );

  if (handoffVault && manifest.halvingVault?.vaultId) {
    const vaultHash = await hashCloneId(manifest.halvingVault.vaultId);
    tx.add(
      buildTransferHalvingBeneficiaryIx({
        programId,
        currentBeneficiary: deployer.publicKey,
        newBeneficiary: destPubkey,
        dcloneMint,
        vaultIdHash: vaultHash,
      })
    );
  }

  const sig = await sendTx(conn, tx, [deployer]);
  console.log(`Swept ${formatUnits(sweepAmount, 8)} $DCLONE -> ${destPubkey.toBase58()}`);
  if (handoffVault) {
    console.log(`BTC HalvingVault beneficiary handed off to ${destPubkey.toBase58()} (lock intact!)`);
  }
  console.log(`TX Signature: ${sig}`);
}

main().catch((err) => {
  console.error("SWEEP FAILED:", err);
  process.exit(1);
});
