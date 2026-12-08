import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
  getMint,
} from "@solana/spl-token";
import {
  type ClonePool,
  type ProtocolState,
  type StablePool,
  decodeClonePool,
  decodeProtocolState,
  decodeStablePool,
} from "@sdk/index";
import deploymentRaw from "../config/devnet-deployment.json";

export interface DeploymentManifest {
  network: string;
  rpcUrl: string;
  localFaucetUrl?: string;
  deployedAt: string;
  programId: string;
  deployer: string;
  genesisTreasuryAddress?: string;
  genesisTreasuryBalanceDclone?: string;
  dcloneMint: string;
  usdcMint: string;
  protocolPda: string;
  stablePoolPda: string;
  stableVaultPda: string;
  stableDcloneVaultPda: string;
  halvingVault?: {
    vaultId: string;
    vaultPda: string;
    tokenVaultPda: string;
    beneficiary: string;
    totalLocked: string;
    epochDurationSecs: string;
    initTx: string;
  };
  hardwareWallet?: string;
  hardwareWalletBalanceDclone?: string;
  metaplexBrandedMint?: {
    name: string;
    symbol: string;
    uri: string;
    isMutable: boolean;
    mint: string;
    metadataPda: string;
    metadataTx: string;
    revokeMintTx: string;
    solscanUrl: string;
  };
  verifiedSnapshot: {
    dcloneGenesisSupply: string;
    dcloneLiveSupply: string;
    dcloneBurnedTotal: string;
    dcloneMintAuthorityRevoked: boolean;
    dcloneFreezeAuthorityRevoked: boolean;
    atlasLiveSupply: string;
    atlasMintAuthorityRevoked: boolean;
  };
  clones: Array<{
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
  }>;
  transactions: Record<string, string>;
}

export const DEPLOYMENT = deploymentRaw as DeploymentManifest;

export interface LiveCloneItem {
  pool: ClonePool;
  poolAddress: PublicKey;
  dcloneReserve: bigint;
  cloneReserve: bigint;
  creatorFeeBalance: bigint;
  liveSupply: bigint;
  mintAuthorityRevoked: boolean;
  freezeAuthorityRevoked: boolean;
}

export interface LiveProtocolSnapshot {
  protocol: ProtocolState;
  dcloneLiveSupply: bigint;
  dcloneMintRevoked: boolean;
  dcloneFreezeRevoked: boolean;
  stablePool: StablePool | null;
  stableUsdcReserve: bigint;
  stableDcloneReserve: bigint;
  clones: LiveCloneItem[];
}

export interface WalletBalances {
  sol: number;
  usdc: bigint;
  dclone: bigint;
  clones: Record<string, bigint>;
}

export interface InjectedWalletProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  publicKey?: PublicKey | { toBase58(): string };
  connect: () => Promise<{ publicKey: { toBase58(): string } }>;
  disconnect?: () => Promise<void>;
  signAndSendTransaction: (
    tx: Transaction
  ) => Promise<{ signature: string } | string>;
}

export type ActiveSigner =
  | { kind: "injected"; label: string; pubkey: PublicKey; provider: InjectedWalletProvider }
  | { kind: "burner"; label: string; pubkey: PublicKey; keypair: Keypair };

const BURNER_STORAGE_KEY = "deepclone_devnet_burner_v1";

export function getOrCreateBurnerWallet(): ActiveSigner {
  const saved = localStorage.getItem(BURNER_STORAGE_KEY);
  let kp: Keypair;
  if (saved) {
    kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(saved)));
  } else {
    kp = Keypair.generate();
    localStorage.setItem(BURNER_STORAGE_KEY, JSON.stringify(Array.from(kp.secretKey)));
  }
  return { kind: "burner", label: "Devnet 临时测试钱包", pubkey: kp.publicKey, keypair: kp };
}

export function detectInjectedWallet(): { label: string; provider: InjectedWalletProvider } | null {
  const w = window as unknown as {
    phantom?: { solana?: InjectedWalletProvider };
    solana?: InjectedWalletProvider;
    solflare?: InjectedWalletProvider;
  };
  if (w.phantom?.solana?.isPhantom) {
    return { label: "Phantom", provider: w.phantom.solana };
  }
  if (w.solana?.isPhantom) {
    return { label: "Phantom", provider: w.solana };
  }
  if (w.solflare?.isSolflare) {
    return { label: "Solflare", provider: w.solflare };
  }
  if (w.solana) {
    return { label: "Solana Wallet", provider: w.solana };
  }
  return null;
}

export function solscanAccountUrl(addr: string): string {
  if (DEPLOYMENT.network === "localnet") {
    return `https://explorer.solana.com/address/${addr}?cluster=custom&customUrl=${encodeURIComponent(DEPLOYMENT.rpcUrl)}`;
  }
  return `https://solscan.io/account/${addr}?cluster=devnet`;
}

export function solscanTxUrl(sig: string): string {
  if (DEPLOYMENT.network === "localnet") {
    return `https://explorer.solana.com/tx/${sig}?cluster=custom&customUrl=${encodeURIComponent(DEPLOYMENT.rpcUrl)}`;
  }
  return `https://solscan.io/tx/${sig}?cluster=devnet`;
}

export function shortAddr(addr: string): string {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export async function fetchLiveProtocolSnapshot(conn: Connection): Promise<LiveProtocolSnapshot> {
  const programId = new PublicKey(DEPLOYMENT.programId);
  const protocolPda = new PublicKey(DEPLOYMENT.protocolPda);
  const dcloneMintPk = new PublicKey(DEPLOYMENT.dcloneMint);
  const stablePoolPk = new PublicKey(DEPLOYMENT.stablePoolPda);

  const [protoAcc, dcloneMintInfo, stablePoolAcc, programAccounts] = await Promise.all([
    conn.getAccountInfo(protocolPda),
    getMint(conn, dcloneMintPk),
    conn.getAccountInfo(stablePoolPk),
    conn.getProgramAccounts(programId),
  ]);

  if (!protoAcc) {
    throw new Error("Protocol PDA account not found on current RPC");
  }
  const protocol = decodeProtocolState(protoAcc.data);

  let stablePool: StablePool | null = null;
  let stableUsdcReserve = 0n;
  let stableDcloneReserve = 0n;
  if (stablePoolAcc) {
    stablePool = decodeStablePool(stablePoolAcc.data, stablePoolPk);
    const [sv, dv] = await Promise.all([
      getAccount(conn, stablePool.stableVault),
      getAccount(conn, stablePool.dcloneVault),
    ]);
    stableUsdcReserve = sv.amount;
    stableDcloneReserve = dv.amount;
  }

  const cloneDecoderDisc = "DC_CLONE";
  const td = new TextDecoder();
  const clonePoolAccounts = programAccounts.filter(
    (a) =>
      a.account.data.length >= 8 &&
      td.decode(a.account.data.subarray(0, 8)) === cloneDecoderDisc
  );

  const clones: LiveCloneItem[] = [];
  for (const item of clonePoolAccounts) {
    const pool = decodeClonePool(item.account.data, item.pubkey);
    if (!pool.protocol.equals(protocolPda)) continue;
    const [dv, cv, fv, cm] = await Promise.all([
      getAccount(conn, pool.dcloneVault),
      getAccount(conn, pool.cloneVault),
      getAccount(conn, pool.creatorFeeVault),
      getMint(conn, pool.cloneMint),
    ]);
    clones.push({
      pool,
      poolAddress: item.pubkey,
      dcloneReserve: dv.amount,
      cloneReserve: cv.amount,
      creatorFeeBalance: fv.amount,
      liveSupply: cm.supply,
      mintAuthorityRevoked: cm.mintAuthority === null,
      freezeAuthorityRevoked: cm.freezeAuthority === null,
    });
  }
  clones.sort((a, b) => Number(a.pool.cloneIndex - b.pool.cloneIndex));

  return {
    protocol,
    dcloneLiveSupply: dcloneMintInfo.supply,
    dcloneMintRevoked: dcloneMintInfo.mintAuthority === null,
    dcloneFreezeRevoked: dcloneMintInfo.freezeAuthority === null,
    stablePool,
    stableUsdcReserve,
    stableDcloneReserve,
    clones,
  };
}

export async function fetchWalletBalances(
  conn: Connection,
  owner: PublicKey,
  clones: LiveCloneItem[]
): Promise<WalletBalances> {
  const dcloneMintPk = new PublicKey(DEPLOYMENT.dcloneMint);
  const usdcMintPk = new PublicKey(DEPLOYMENT.usdcMint);

  const solLamports = await conn.getBalance(owner);
  const readSpl = async (mint: PublicKey): Promise<bigint> => {
    try {
      const ata = getAssociatedTokenAddressSync(mint, owner);
      const acc = await getAccount(conn, ata);
      return acc.amount;
    } catch {
      return 0n;
    }
  };

  const [usdc, dclone] = await Promise.all([readSpl(usdcMintPk), readSpl(dcloneMintPk)]);
  const cloneEntries = await Promise.all(
    clones.map(async (c) => [c.pool.cloneMint.toBase58(), await readSpl(c.pool.cloneMint)] as const)
  );
  return {
    sol: solLamports / LAMPORTS_PER_SOL,
    usdc,
    dclone,
    clones: Object.fromEntries(cloneEntries),
  };
}

export function ensureAtaIx(payer: PublicKey, owner: PublicKey, mint: PublicKey) {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  const ix = createAssociatedTokenAccountIdempotentInstruction(payer, ata, owner, mint);
  return { ata, ix };
}

export async function sendSignedTx(
  conn: Connection,
  signer: ActiveSigner,
  instructions: TransactionInstruction[]
): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({
    feePayer: signer.pubkey,
    blockhash,
    lastValidBlockHeight,
  });
  for (const ix of instructions) tx.add(ix);

  let sig: string;
  if (signer.kind === "burner") {
    tx.sign(signer.keypair);
    sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  } else {
    const res = await signer.provider.signAndSendTransaction(tx);
    sig = typeof res === "string" ? res : res.signature;
  }
  await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  return sig;
}
