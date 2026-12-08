import {
  PublicKey,
  SYSVAR_RENT_PUBKEY,
  SystemProgram,
  TransactionInstruction,
} from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { BorshWriter } from "./codec.js";
import {
  deriveClonePoolPdas,
  deriveHalvingVaultPdas,
  deriveProtocolPda,
  deriveStablePoolPdas,
} from "./state.js";

export function buildInitializeProtocolIx(params: {
  programId: PublicKey;
  authority: PublicKey;
  dcloneMint: PublicKey;
  initialCreateCost: bigint;
  halvingInterval: bigint;
  createBurnBps: number;
  tradeFeeBps: number;
  dcloneMinSupplyFloor: bigint;
  cloneTokenSupply: bigint;
  cloneMinSupplyFloor: bigint;
}): TransactionInstruction {
  const [protocolPda] = deriveProtocolPda(params.programId, params.dcloneMint);
  const data = new BorshWriter()
    .u8(0)
    .u64(params.initialCreateCost)
    .u64(params.halvingInterval)
    .u16(params.createBurnBps)
    .u16(params.tradeFeeBps)
    .u64(params.dcloneMinSupplyFloor)
    .u64(params.cloneTokenSupply)
    .u64(params.cloneMinSupplyFloor)
    .toBuffer();

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.authority, isSigner: true, isWritable: true },
      { pubkey: protocolPda, isSigner: false, isWritable: true },
      { pubkey: params.dcloneMint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildInitializeStablePoolIx(params: {
  programId: PublicKey;
  authority: PublicKey;
  dcloneMint: PublicKey;
  stableMint: PublicKey;
  authorityStableAta: PublicKey;
  authorityDcloneAta: PublicKey;
  feeBps: number;
  initialStableAmount: bigint;
  initialDcloneAmount: bigint;
}): TransactionInstruction {
  const [protocolPda] = deriveProtocolPda(params.programId, params.dcloneMint);
  const { stablePool, stableVault, dcloneVault } = deriveStablePoolPdas(
    params.programId,
    protocolPda,
    params.stableMint
  );

  const data = new BorshWriter()
    .u8(1)
    .u16(params.feeBps)
    .u64(params.initialStableAmount)
    .u64(params.initialDcloneAmount)
    .toBuffer();

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.authority, isSigner: true, isWritable: true },
      { pubkey: protocolPda, isSigner: false, isWritable: false },
      { pubkey: params.stableMint, isSigner: false, isWritable: false },
      { pubkey: params.dcloneMint, isSigner: false, isWritable: false },
      { pubkey: stablePool, isSigner: false, isWritable: true },
      { pubkey: stableVault, isSigner: false, isWritable: true },
      { pubkey: dcloneVault, isSigner: false, isWritable: true },
      { pubkey: params.authorityStableAta, isSigner: false, isWritable: true },
      { pubkey: params.authorityDcloneAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildSwapStableForDcloneIx(params: {
  programId: PublicKey;
  user: PublicKey;
  dcloneMint: PublicKey;
  stableMint: PublicKey;
  userStableAta: PublicKey;
  userDcloneAta: PublicKey;
  amountInStable: bigint;
  minOutDclone: bigint;
}): TransactionInstruction {
  const [protocolPda] = deriveProtocolPda(params.programId, params.dcloneMint);
  const { stablePool, stableVault, dcloneVault } = deriveStablePoolPdas(
    params.programId,
    protocolPda,
    params.stableMint
  );
  const data = new BorshWriter()
    .u8(2)
    .u64(params.amountInStable)
    .u64(params.minOutDclone)
    .toBuffer();

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.user, isSigner: true, isWritable: false },
      { pubkey: protocolPda, isSigner: false, isWritable: false },
      { pubkey: stablePool, isSigner: false, isWritable: true },
      { pubkey: stableVault, isSigner: false, isWritable: true },
      { pubkey: dcloneVault, isSigner: false, isWritable: true },
      { pubkey: params.userStableAta, isSigner: false, isWritable: true },
      { pubkey: params.userDcloneAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildSwapDcloneForStableIx(params: {
  programId: PublicKey;
  user: PublicKey;
  dcloneMint: PublicKey;
  stableMint: PublicKey;
  userDcloneAta: PublicKey;
  userStableAta: PublicKey;
  amountInDclone: bigint;
  minOutStable: bigint;
}): TransactionInstruction {
  const [protocolPda] = deriveProtocolPda(params.programId, params.dcloneMint);
  const { stablePool, stableVault, dcloneVault } = deriveStablePoolPdas(
    params.programId,
    protocolPda,
    params.stableMint
  );
  const data = new BorshWriter()
    .u8(3)
    .u64(params.amountInDclone)
    .u64(params.minOutStable)
    .toBuffer();

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.user, isSigner: true, isWritable: false },
      { pubkey: protocolPda, isSigner: false, isWritable: false },
      { pubkey: stablePool, isSigner: false, isWritable: true },
      { pubkey: stableVault, isSigner: false, isWritable: true },
      { pubkey: dcloneVault, isSigner: false, isWritable: true },
      { pubkey: params.userDcloneAta, isSigner: false, isWritable: true },
      { pubkey: params.userStableAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildCreateCloneTokenIx(params: {
  programId: PublicKey;
  creator: PublicKey;
  dcloneMint: PublicKey;
  creatorDcloneAta: PublicKey;
  cloneIdHash: Uint8Array;
  name: string;
  symbol: string;
  uri: string;
  accessThreshold: bigint;
}): TransactionInstruction {
  const [protocolPda] = deriveProtocolPda(params.programId, params.dcloneMint);
  const { clonePool, cloneMint, dcloneVault, cloneVault, creatorFeeVault } = deriveClonePoolPdas(
    params.programId,
    protocolPda,
    params.cloneIdHash
  );

  const data = new BorshWriter()
    .u8(4)
    .fixedBytes(params.cloneIdHash, 32)
    .string(params.name)
    .string(params.symbol)
    .string(params.uri)
    .u64(params.accessThreshold)
    .toBuffer();

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.creator, isSigner: true, isWritable: true },
      { pubkey: protocolPda, isSigner: false, isWritable: true },
      { pubkey: params.dcloneMint, isSigner: false, isWritable: true },
      { pubkey: params.creatorDcloneAta, isSigner: false, isWritable: true },
      { pubkey: clonePool, isSigner: false, isWritable: true },
      { pubkey: cloneMint, isSigner: false, isWritable: true },
      { pubkey: dcloneVault, isSigner: false, isWritable: true },
      { pubkey: cloneVault, isSigner: false, isWritable: true },
      { pubkey: creatorFeeVault, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildBuyCloneTokenIx(params: {
  programId: PublicKey;
  buyer: PublicKey;
  dcloneMint: PublicKey;
  cloneIdHash: Uint8Array;
  buyerDcloneAta: PublicKey;
  buyerCloneAta: PublicKey;
  amountInDclone: bigint;
  minOutClone: bigint;
}): TransactionInstruction {
  const [protocolPda] = deriveProtocolPda(params.programId, params.dcloneMint);
  const { clonePool, dcloneVault, cloneVault, creatorFeeVault } = deriveClonePoolPdas(
    params.programId,
    protocolPda,
    params.cloneIdHash
  );

  const data = new BorshWriter()
    .u8(5)
    .u64(params.amountInDclone)
    .u64(params.minOutClone)
    .toBuffer();

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.buyer, isSigner: true, isWritable: false },
      { pubkey: protocolPda, isSigner: false, isWritable: true },
      { pubkey: clonePool, isSigner: false, isWritable: true },
      { pubkey: params.dcloneMint, isSigner: false, isWritable: true },
      { pubkey: dcloneVault, isSigner: false, isWritable: true },
      { pubkey: cloneVault, isSigner: false, isWritable: true },
      { pubkey: creatorFeeVault, isSigner: false, isWritable: true },
      { pubkey: params.buyerDcloneAta, isSigner: false, isWritable: true },
      { pubkey: params.buyerCloneAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildSellCloneTokenIx(params: {
  programId: PublicKey;
  seller: PublicKey;
  dcloneMint: PublicKey;
  cloneIdHash: Uint8Array;
  sellerCloneAta: PublicKey;
  sellerDcloneAta: PublicKey;
  amountInClone: bigint;
  minOutDclone: bigint;
}): TransactionInstruction {
  const [protocolPda] = deriveProtocolPda(params.programId, params.dcloneMint);
  const { clonePool, dcloneVault, cloneVault, creatorFeeVault } = deriveClonePoolPdas(
    params.programId,
    protocolPda,
    params.cloneIdHash
  );

  const data = new BorshWriter()
    .u8(6)
    .u64(params.amountInClone)
    .u64(params.minOutDclone)
    .toBuffer();

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.seller, isSigner: true, isWritable: false },
      { pubkey: protocolPda, isSigner: false, isWritable: true },
      { pubkey: clonePool, isSigner: false, isWritable: true },
      { pubkey: params.dcloneMint, isSigner: false, isWritable: true },
      { pubkey: dcloneVault, isSigner: false, isWritable: true },
      { pubkey: cloneVault, isSigner: false, isWritable: true },
      { pubkey: creatorFeeVault, isSigner: false, isWritable: true },
      { pubkey: params.sellerCloneAta, isSigner: false, isWritable: true },
      { pubkey: params.sellerDcloneAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildPayForUsageIx(params: {
  programId: PublicKey;
  payer: PublicKey;
  dcloneMint: PublicKey;
  cloneIdHash: Uint8Array;
  payerDcloneAta: PublicKey;
  amountDclone: bigint;
}): TransactionInstruction {
  const [protocolPda] = deriveProtocolPda(params.programId, params.dcloneMint);
  const { clonePool, cloneMint, dcloneVault, cloneVault, creatorFeeVault } = deriveClonePoolPdas(
    params.programId,
    protocolPda,
    params.cloneIdHash
  );

  const data = new BorshWriter().u8(7).u64(params.amountDclone).toBuffer();

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.payer, isSigner: true, isWritable: false },
      { pubkey: protocolPda, isSigner: false, isWritable: true },
      { pubkey: clonePool, isSigner: false, isWritable: true },
      { pubkey: params.dcloneMint, isSigner: false, isWritable: true },
      { pubkey: cloneMint, isSigner: false, isWritable: true },
      { pubkey: dcloneVault, isSigner: false, isWritable: true },
      { pubkey: cloneVault, isSigner: false, isWritable: true },
      { pubkey: creatorFeeVault, isSigner: false, isWritable: true },
      { pubkey: params.payerDcloneAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildClaimCreatorFeesIx(params: {
  programId: PublicKey;
  creator: PublicKey;
  dcloneMint: PublicKey;
  cloneIdHash: Uint8Array;
  creatorDcloneAta: PublicKey;
}): TransactionInstruction {
  const [protocolPda] = deriveProtocolPda(params.programId, params.dcloneMint);
  const { clonePool, creatorFeeVault } = deriveClonePoolPdas(
    params.programId,
    protocolPda,
    params.cloneIdHash
  );

  const data = new BorshWriter().u8(8).toBuffer();

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.creator, isSigner: true, isWritable: false },
      { pubkey: clonePool, isSigner: false, isWritable: false },
      { pubkey: creatorFeeVault, isSigner: false, isWritable: true },
      { pubkey: params.creatorDcloneAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildInitializeHalvingVaultIx(params: {
  programId: PublicKey;
  funder: PublicKey;
  dcloneMint: PublicKey;
  beneficiary: PublicKey;
  funderDcloneAta: PublicKey;
  vaultIdHash: Uint8Array;
  totalLocked: bigint;
  epochDurationSecs: bigint;
}): TransactionInstruction {
  const [protocolPda] = deriveProtocolPda(params.programId, params.dcloneMint);
  const { halvingVault, tokenVault } = deriveHalvingVaultPdas(
    params.programId,
    protocolPda,
    params.vaultIdHash
  );

  const data = new BorshWriter()
    .u8(9)
    .fixedBytes(params.vaultIdHash, 32)
    .u64(params.totalLocked)
    .u64(params.epochDurationSecs)
    .toBuffer();

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.funder, isSigner: true, isWritable: true },
      { pubkey: protocolPda, isSigner: false, isWritable: false },
      { pubkey: params.dcloneMint, isSigner: false, isWritable: false },
      { pubkey: params.beneficiary, isSigner: false, isWritable: false },
      { pubkey: halvingVault, isSigner: false, isWritable: true },
      { pubkey: tokenVault, isSigner: false, isWritable: true },
      { pubkey: params.funderDcloneAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildClaimHalvingReleaseIx(params: {
  programId: PublicKey;
  beneficiary: PublicKey;
  dcloneMint: PublicKey;
  vaultIdHash: Uint8Array;
  beneficiaryDcloneAta: PublicKey;
}): TransactionInstruction {
  const [protocolPda] = deriveProtocolPda(params.programId, params.dcloneMint);
  const { halvingVault, tokenVault } = deriveHalvingVaultPdas(
    params.programId,
    protocolPda,
    params.vaultIdHash
  );

  const data = new BorshWriter().u8(10).toBuffer();

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.beneficiary, isSigner: true, isWritable: false },
      { pubkey: halvingVault, isSigner: false, isWritable: true },
      { pubkey: tokenVault, isSigner: false, isWritable: true },
      { pubkey: params.beneficiaryDcloneAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function buildTransferHalvingBeneficiaryIx(params: {
  programId: PublicKey;
  currentBeneficiary: PublicKey;
  newBeneficiary: PublicKey;
  dcloneMint: PublicKey;
  vaultIdHash: Uint8Array;
}): TransactionInstruction {
  const [protocolPda] = deriveProtocolPda(params.programId, params.dcloneMint);
  const { halvingVault } = deriveHalvingVaultPdas(
    params.programId,
    protocolPda,
    params.vaultIdHash
  );

  const data = new BorshWriter().u8(11).toBuffer();

  return new TransactionInstruction({
    programId: params.programId,
    keys: [
      { pubkey: params.currentBeneficiary, isSigner: true, isWritable: false },
      { pubkey: halvingVault, isSigner: false, isWritable: true },
      { pubkey: params.newBeneficiary, isSigner: false, isWritable: false },
    ],
    data,
  });
}
