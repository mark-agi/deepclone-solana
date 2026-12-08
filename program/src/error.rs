use solana_program::program_error::ProgramError;
use thiserror::Error;

#[derive(Error, Debug, Copy, Clone, PartialEq, Eq)]
pub enum DeepCloneError {
    #[error("Invalid instruction payload")]
    InvalidInstruction,

    #[error("Account already initialized")]
    AlreadyInitialized,

    #[error("Account is not initialized or has invalid discriminator")]
    InvalidAccountData,

    #[error("Derived PDA does not match provided account")]
    InvalidPda,

    #[error("Unauthorized signer")]
    Unauthorized,

    #[error("Invalid $DCLONE genesis mint: must be 8 decimals, exact hard cap, and Mint + Freeze authorities revoked")]
    InvalidGenesisMint,

    #[error("Invalid token account owner or mint")]
    InvalidTokenAccount,

    #[error("Invalid parameter value")]
    InvalidParameter,

    #[error("Arithmetic overflow or underflow")]
    MathOverflow,

    #[error("Zero input or output amount")]
    ZeroAmount,

    #[error("Slippage tolerance exceeded")]
    SlippageExceeded,

    #[error("Pool liquidity exhausted")]
    InsufficientLiquidity,

    #[error("Metadata field exceeds maximum allowed length")]
    MetadataTooLong,

    #[error("No creator fees available to claim")]
    NoFeesToClaim,

    #[error("No BTC-halving vested tokens available to release yet")]
    NothingToRelease,
}

impl From<DeepCloneError> for ProgramError {
    fn from(e: DeepCloneError) -> Self {
        ProgramError::Custom(e as u32)
    }
}
