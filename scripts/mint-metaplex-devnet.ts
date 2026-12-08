import fs from "node:fs";
import path from "node:path";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  AuthorityType,
  createAssociatedTokenAccountIdempotent,
  createMint,
  getMint,
  mintTo,
  setAuthority,
} from "@solana/spl-token";
import { BorshWriter, DCLONE_DECIMALS, DCLONE_GENESIS_SUPPLY } from "../sdk/src/index.js";

/**
 * Demonstrates attaching official Metaplex Token Metadata ("MyDeepClone" / "DCLONE" + Infinity Logo URI)
 * BEFORE revoking Mint Authority & locking metadata as immutable (`isMutable = false`) on Solana Devnet.
 *
 * Official Metaplex Token Metadata Program: metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s
 * CreateMetadataAccountV3 discriminator = 33
 */
const ROOT = path.resolve(import.meta.dirname, "..");
const DEPLOYER_KEY_PATH = path.join(ROOT, ".keys", "devnet-deployer.json");
const MANIFEST_PATH = path.join(ROOT, "web", "src", "config", "devnet-deployment.json");
const MYDEEPCLONE_CONFIG_PATH = path.resolve(
  ROOT,
  "../deepclone-v2/website/src/solana-protocol-config.json"
);
const DEVNET_RPC = "https://api.devnet.solana.com";
const METAPLEX_PROGRAM_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

function deriveMetadataPda(mint: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("metadata"), METAPLEX_PROGRAM_ID.toBuffer(), mint.toBuffer()],
    METAPLEX_PROGRAM_ID
  );
  return pda;
}

function buildCreateMetadataAccountV3Ix(params: {
  mint: PublicKey;
  mintAuthority: PublicKey;
  payer: PublicKey;
  updateAuthority: PublicKey;
  name: string;
  symbol: string;
  uri: string;
  isMutable: boolean;
}): TransactionInstruction {
  const metadataPda = deriveMetadataPda(params.mint);

  // Borsh layout for CreateMetadataAccountV3:
  // u8(33)
  // DataV2:
  //   name: String
  //   symbol: String
  //   uri: String
  //   seller_fee_basis_points: u16 (0)
  //   creators: Option<Vec<Creator>> -> u8(0) None
  //   collection: Option<Collection> -> u8(0) None
  //   uses: Option<Uses> -> u8(0) None
  // is_mutable: bool (u8)
  // collection_details: Option<CollectionDetails> -> u8(0) None
  const data = new BorshWriter()
    .u8(33)
    .string(params.name)
    .string(params.symbol)
    .string(params.uri)
    .u16(0)
    .u8(0) // creators = None
    .u8(0) // collection = None
    .u8(0) // uses = None
    .u8(params.isMutable ? 1 : 0)
    .u8(0) // collection_details = None
    .toBuffer();

  return new TransactionInstruction({
    programId: METAPLEX_PROGRAM_ID,
    keys: [
      { pubkey: metadataPda, isSigner: false, isWritable: true },
      { pubkey: params.mint, isSigner: false, isWritable: false },
      { pubkey: params.mintAuthority, isSigner: true, isWritable: false },
      { pubkey: params.payer, isSigner: true, isWritable: true },
      { pubkey: params.updateAuthority, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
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
  const deployer = Keypair.fromSecretKey(
    Uint8Array.from(JSON.parse(fs.readFileSync(DEPLOYER_KEY_PATH, "utf8")))
  );
  const conn = new Connection(DEVNET_RPC, "confirmed");

  console.log("1. Creating Metaplex-named Devnet mint: MyDeepClone ($DCLONE)...");
  const mint = await createMint(conn, deployer, deployer.publicKey, null, DCLONE_DECIMALS);
  const ata = await createAssociatedTokenAccountIdempotent(conn, deployer, mint, deployer.publicKey);
  await mintTo(conn, deployer, mint, ata, deployer, DCLONE_GENESIS_SUPPLY);

  const metadataUri = "https://mydeepclone.com/assets/dclone-metadata.json";
  const metadataPda = deriveMetadataPda(mint);

  console.log("2. Writing IMMUTABLE Metaplex Metadata (name=MyDeepClone, symbol=DCLONE, isMutable=false)...");
  const txMeta = await sendTx(
    conn,
    new Transaction()
      .add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 }))
      .add(
        buildCreateMetadataAccountV3Ix({
          mint,
          mintAuthority: deployer.publicKey,
          payer: deployer.publicKey,
          updateAuthority: deployer.publicKey,
          name: "MyDeepClone",
          symbol: "DCLONE",
          uri: metadataUri,
          isMutable: false, // Permanently immutable!
        })
      ),
    [deployer]
  );

  console.log("3. Permanently revoking Mint Authority -> None...");
  const txRevoke = await setAuthority(
    conn,
    deployer,
    mint,
    deployer,
    AuthorityType.MintTokens,
    null
  );

  const verified = await getMint(conn, mint);
  const metaAcc = await conn.getAccountInfo(metadataPda);
  if (!metaAcc || verified.mintAuthority !== null || verified.freezeAuthority !== null) {
    throw new Error("Verification failed");
  }

  console.log(`✓ Metaplex-verified Devnet Mint: ${mint.toBase58()}`);
  console.log(`✓ Metadata PDA: ${metadataPda.toBase58()} (tx: ${txMeta})`);
  console.log(`✓ Mint Revoked TX: ${txRevoke}`);
  console.log(`✓ Solscan Devnet: https://solscan.io/token/${mint.toBase58()}?cluster=devnet`);

  // Record in deployment manifest for easy inspection without replacing active protocol mint
  if (fs.existsSync(MANIFEST_PATH)) {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    manifest.metaplexBrandedMint = {
      name: "MyDeepClone",
      symbol: "DCLONE",
      uri: metadataUri,
      isMutable: false,
      mint: mint.toBase58(),
      metadataPda: metadataPda.toBase58(),
      metadataTx: txMeta,
      revokeMintTx: txRevoke,
      solscanUrl: `https://solscan.io/token/${mint.toBase58()}?cluster=devnet`,
    };
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
    if (fs.existsSync(MYDEEPCLONE_CONFIG_PATH)) {
      fs.writeFileSync(MYDEEPCLONE_CONFIG_PATH, JSON.stringify(manifest, null, 2));
    }
  }
}

main().catch((err) => {
  console.error("METAPLEX MINT FAILED:", err);
  process.exit(1);
});
