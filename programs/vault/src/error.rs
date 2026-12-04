use anchor_lang::prelude::*;

#[error_code]
pub enum VaultError {
    #[msg("Protocol is paused: new positions are blocked")]
    Paused,
    #[msg("Market is not open for this action")]
    MarketClosed,
    #[msg("Price is stale or timestamped in the future")]
    StalePrice,
    #[msg("Leverage is outside the allowed range")]
    LeverageTooHigh,
    #[msg("Margin is below the minimum")]
    MarginTooLow,
    #[msg("Pool does not have enough free liquidity")]
    InsufficientPoolLiquidity,
    #[msg("Per-market exposure cap exceeded")]
    MarketCapExceeded,
    #[msg("Position is not liquidatable")]
    NotLiquidatable,
    #[msg("Market is not resolved")]
    MarketNotResolved,
    #[msg("Signer is not authorized")]
    Unauthorized,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Price must be within [0, 1] (and strictly inside it to open)")]
    InvalidPrice,
    #[msg("Invalid outcome index")]
    InvalidOutcome,
    #[msg("Invalid configuration value")]
    InvalidConfig,
    #[msg("Amount must be greater than zero")]
    InvalidAmount,
    #[msg("Daily faucet limit exceeded")]
    FaucetLimitExceeded,
    #[msg("Market close time must be in the future")]
    CloseTimeInPast,
    #[msg("Market has not reached its close time")]
    MarketNotPastClose,
    #[msg("Market is already resolved or voided")]
    MarketAlreadyResolved,
    #[msg("Market id does not match sha256(source, source_id)")]
    InvalidMarketId,
    #[msg("Source id is empty or too long")]
    InvalidSourceId,
    #[msg("Position size rounds to zero shares")]
    ZeroShares,
    #[msg("Mint has the wrong decimals")]
    InvalidMintDecimals,
    #[msg("Market is not in its reduce-only phase")]
    NotReduceOnly,
    #[msg("Position is already fully collateralised (1x)")]
    AlreadyDeleveraged,
    #[msg("Position equity is not positive: liquidate it instead")]
    PositionInsolvent,
    #[msg("Reduce-only time must be in the future and not after the close")]
    InvalidReduceOnlyTime,
    #[msg("In reduce-only, a position with equity left is cut to 1x, not liquidated")]
    CutNotLiquidate,
    #[msg("This position would be liquidatable as soon as it opens: use less leverage")]
    OpenWouldBeLiquidatable,
    #[msg("A price snapshot cannot be older than the one it replaces")]
    SnapshotOutOfOrder,
    #[msg("The snapshot already holds the market's result, which cannot change")]
    SnapshotFinal,
    #[msg("The latest snapshot shows no final result at the source")]
    SourceNotFinal,
    #[msg("No signed price quote just before this instruction")]
    QuoteMissing,
    #[msg("The price quote's signature check is malformed")]
    QuoteMalformed,
    #[msg("The price quote is not signed by the price signer")]
    QuoteWrongSigner,
    #[msg("The signed price quote does not match this trade")]
    QuoteMismatch,
    #[msg("The price quote has expired")]
    QuoteExpired,
    #[msg("The trade is larger than the quoted size")]
    QuoteSizeExceeded,
    #[msg("Position nonce must be higher than this trader's last one (a quote works once)")]
    NonceReused,
    #[msg("Reduce-only can only move earlier")]
    ReduceOnlyNotEarlier,
    #[msg("New positions must have stopped before the closing snapshot is frozen")]
    MarketStillOpen,
    #[msg("The closing snapshot is already frozen")]
    ClosingAlreadyFrozen,
    #[msg("The latest snapshot holds a result: it cannot be the closing snapshot")]
    SnapshotHasResult,
    #[msg("No closing snapshot is frozen for this market")]
    ClosingNotFrozen,
    #[msg("Only the operator may process positions until the closing window ends")]
    ClosingWindowOpen,
    #[msg("This position needs no closing processing (it is fully paid)")]
    NotAtRisk,
    #[msg("Process this position at the closing snapshot before settling it")]
    NeedsClosingProcessing,
    #[msg("This side of the market has reached its payout cap")]
    SideCapExceeded,
    #[msg("This position must be held for the minimum time before it can be closed")]
    HoldTimeNotMet,
    #[msg("The LP amount out is below the signed minimum")]
    LpBelowMinimum,
    #[msg("The quoted LP share price is outside what the pool's books allow")]
    LpPriceOutOfBand,
    #[msg("Closing this much leaves less than the minimum margin; close the whole position instead")]
    ReduceLeavesTooLittle,
    #[msg("The config account already has the current layout")]
    ConfigUpToDate,
    #[msg("New positions open only between the configured lowest and highest prices")]
    OpenPriceOutOfRange,
    #[msg("The borrow curve must rise (lowest <= kink <= highest), stay within 10000 bps a day and kink below 100% utilization")]
    InvalidBorrowCurve,
    #[msg("The borrow fee starts now or later, never in the past, and its start cannot move once set")]
    BorrowStartInvalid,
    #[msg("The account already has the current layout")]
    AccountUpToDate,
    #[msg("The holding fee owed is more than the margin plus this deposit; add more or close the position")]
    FeesExceedMargin,
    #[msg("The keeper reward is at most 10 devnet test USDC and at most 10% of the value liquidated")]
    InvalidKeeperReward,
    #[msg("The risk tier is not set, or its settings are out of range")]
    InvalidRiskTier,
}
