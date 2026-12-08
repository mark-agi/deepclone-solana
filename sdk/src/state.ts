import { PublicKey } from "@solana/web3.js";
import { BorshReader } from "./codec.js";
import { DISCRIMINATORS, SEEDS } from "./constants.js";

export interface ProtocolState {
  bump: number;
  authority: PublicKey;
  dcloneMint: PublicKey;
  initialCreateCost: bigint;
  halvingInterval: bigint;
  createBurnBps: number;
  tradeFeeBps: number;
  usageCreatorBps: number;
  usageCloneBurnBps: number;
  usageDcloneBurnBps: number;
  dcloneMinSupplyFloor: bigint;
  cloneTokenSupply: bigint;
  cloneMinSupplyFloor: bigint;
  totalClones: bigint;
  totalDcloneLocked: bigint;
  totalDcloneBurned: bigint;
  totalUsageCalls: bigint;
}

export interface ClonePool {
  address?: PublicKey;
  bump: number;
  protocol: PublicKey;
  creator: PublicKey;
  cloneIdHash: Uint8Array;
  cloneIndex: bigint;
  cloneMint: PublicKey;
  dcloneVault: PublicKey;
  cloneVault: PublicKey;
  creatorFeeVault: PublicKey;
  accessThreshold: bigint;
  name: string;
  symbol: string;
  uri: string;
  dcloneLockedAtCreation: bigint;
  dcloneBurnedAtCreation: bigint;
  totalVolumeDclone: bigint;
  totalUsageCalls: bigint;
  totalUsageDclone: bigint;
  totalCloneBurned: bigint;
  totalDcloneBurned: bigint;
  totalCreatorFeesEarned: bigint;
}

export interface StablePool {
  address?: PublicKey;
  bump: number;
  protocol: PublicKey;
  stableMint: PublicKey;
  stableVault: PublicKey;
  dcloneVault: PublicKey;
  feeBps: number;
  totalVolumeStable: bigint;
}

export interface HalvingVault {
  address?: PublicKey;
  bump: number;
  protocol: PublicKey;
  beneficiary: PublicKey;
  vaultIdHash: Uint8Array;
  tokenVault: PublicKey;
  totalLocked: bigint;
  totalReleased: bigint;
  startTimestamp: bigint;
  epochDurationSecs: bigint;
}

export async function hashCloneId(cloneId: string): Promise<Uint8Array> {
  const bytes = new TextEncoder().encode(cloneId);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return new Uint8Array(digest);
}

export function deriveProtocolPda(programId: PublicKey, dcloneMint: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([SEEDS.PROTOCOL, dcloneMint.toBytes()], programId);
}

export function deriveStablePoolPdas(
  programId: PublicKey,
  protocolPda: PublicKey,
  stableMint: PublicKey
) {
  const [stablePool] = PublicKey.findProgramAddressSync(
    [SEEDS.STABLE_POOL, protocolPda.toBytes(), stableMint.toBytes()],
    programId
  );
  const [stableVault] = PublicKey.findProgramAddressSync(
    [SEEDS.STABLE_VAULT, stablePool.toBytes()],
    programId
  );
  const [dcloneVault] = PublicKey.findProgramAddressSync(
    [SEEDS.STABLE_DCLONE_VAULT, stablePool.toBytes()],
    programId
  );
  return { stablePool, stableVault, dcloneVault };
}

export function deriveClonePoolPdas(
  programId: PublicKey,
  protocolPda: PublicKey,
  cloneIdHash: Uint8Array
) {
  const [clonePool] = PublicKey.findProgramAddressSync(
    [SEEDS.CLONE_POOL, protocolPda.toBytes(), cloneIdHash],
    programId
  );
  const [cloneMint] = PublicKey.findProgramAddressSync(
    [SEEDS.CLONE_MINT, clonePool.toBytes()],
    programId
  );
  const [dcloneVault] = PublicKey.findProgramAddressSync(
    [SEEDS.CLONE_DCLONE_VAULT, clonePool.toBytes()],
    programId
  );
  const [cloneVault] = PublicKey.findProgramAddressSync(
    [SEEDS.CLONE_TOKEN_VAULT, clonePool.toBytes()],
    programId
  );
  const [creatorFeeVault] = PublicKey.findProgramAddressSync(
    [SEEDS.CLONE_FEE_VAULT, clonePool.toBytes()],
    programId
  );
  return { clonePool, cloneMint, dcloneVault, cloneVault, creatorFeeVault };
}

export function deriveHalvingVaultPdas(
  programId: PublicKey,
  protocolPda: PublicKey,
  vaultIdHash: Uint8Array
) {
  const [halvingVault] = PublicKey.findProgramAddressSync(
    [SEEDS.HALVING_VAULT, protocolPda.toBytes(), vaultIdHash],
    programId
  );
  const [tokenVault] = PublicKey.findProgramAddressSync(
    [SEEDS.HALVING_TOKEN_VAULT, halvingVault.toBytes()],
    programId
  );
  return { halvingVault, tokenVault };
}

export function decodeProtocolState(data: Uint8Array): ProtocolState {
  const r = new BorshReader(data);
  const disc = r.ascii(8);
  if (disc !== DISCRIMINATORS.PROTOCOL) {
    throw new Error(`Invalid ProtocolState discriminator: ${disc}`);
  }
  return {
    bump: r.u8(),
    authority: r.pubkey(),
    dcloneMint: r.pubkey(),
    initialCreateCost: r.u64(),
    halvingInterval: r.u64(),
    createBurnBps: r.u16(),
    tradeFeeBps: r.u16(),
    usageCreatorBps: r.u16(),
    usageCloneBurnBps: r.u16(),
    usageDcloneBurnBps: r.u16(),
    dcloneMinSupplyFloor: r.u64(),
    cloneTokenSupply: r.u64(),
    cloneMinSupplyFloor: r.u64(),
    totalClones: r.u64(),
    totalDcloneLocked: r.u64(),
    totalDcloneBurned: r.u64(),
    totalUsageCalls: r.u64(),
  };
}

export function decodeClonePool(data: Uint8Array, address?: PublicKey): ClonePool {
  const r = new BorshReader(data);
  const disc = r.ascii(8);
  if (disc !== DISCRIMINATORS.CLONE_POOL) {
    throw new Error(`Invalid ClonePool discriminator: ${disc}`);
  }
  return {
    address,
    bump: r.u8(),
    protocol: r.pubkey(),
    creator: r.pubkey(),
    cloneIdHash: r.fixedBytes(32),
    cloneIndex: r.u64(),
    cloneMint: r.pubkey(),
    dcloneVault: r.pubkey(),
    cloneVault: r.pubkey(),
    creatorFeeVault: r.pubkey(),
    accessThreshold: r.u64(),
    name: r.string(),
    symbol: r.string(),
    uri: r.string(),
    dcloneLockedAtCreation: r.u64(),
    dcloneBurnedAtCreation: r.u64(),
    totalVolumeDclone: r.u64(),
    totalUsageCalls: r.u64(),
    totalUsageDclone: r.u64(),
    totalCloneBurned: r.u64(),
    totalDcloneBurned: r.u64(),
    totalCreatorFeesEarned: r.u64(),
  };
}

export function decodeStablePool(data: Uint8Array, address?: PublicKey): StablePool {
  const r = new BorshReader(data);
  const disc = r.ascii(8);
  if (disc !== DISCRIMINATORS.STABLE_POOL) {
    throw new Error(`Invalid StablePool discriminator: ${disc}`);
  }
  return {
    address,
    bump: r.u8(),
    protocol: r.pubkey(),
    stableMint: r.pubkey(),
    stableVault: r.pubkey(),
    dcloneVault: r.pubkey(),
    feeBps: r.u16(),
    totalVolumeStable: r.u64(),
  };
}

export function decodeHalvingVault(data: Uint8Array, address?: PublicKey): HalvingVault {
  const r = new BorshReader(data);
  const disc = r.ascii(8);
  if (disc !== DISCRIMINATORS.HALVING_VAULT) {
    throw new Error(`Invalid HalvingVault discriminator: ${disc}`);
  }
  return {
    address,
    bump: r.u8(),
    protocol: r.pubkey(),
    beneficiary: r.pubkey(),
    vaultIdHash: r.fixedBytes(32),
    tokenVault: r.pubkey(),
    totalLocked: r.u64(),
    totalReleased: r.u64(),
    startTimestamp: r.u64(),
    epochDurationSecs: r.u64(),
  };
}
