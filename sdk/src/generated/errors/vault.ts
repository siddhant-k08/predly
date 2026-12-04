import {
  isProgramError,
  type Address,
  type HasAddress,
  type SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM,
  type SolanaError,
} from "@solana/kit";
import { VAULT_PROGRAM_ADDRESS } from "../programs";

export const VAULT_ERROR__PAUSED = 0x1770;
export const VAULT_ERROR__MARKET_CLOSED = 0x1771;
export const VAULT_ERROR__STALE_PRICE = 0x1772;
export const VAULT_ERROR__LEVERAGE_TOO_HIGH = 0x1773;
export const VAULT_ERROR__MARGIN_TOO_LOW = 0x1774;
export const VAULT_ERROR__INSUFFICIENT_POOL_LIQUIDITY = 0x1775;
export const VAULT_ERROR__MARKET_CAP_EXCEEDED = 0x1776;
export const VAULT_ERROR__NOT_LIQUIDATABLE = 0x1777;
export const VAULT_ERROR__MARKET_NOT_RESOLVED = 0x1778;
export const VAULT_ERROR__UNAUTHORIZED = 0x1779;
export const VAULT_ERROR__MATH_OVERFLOW = 0x177a;
export const VAULT_ERROR__INVALID_PRICE = 0x177b;
export const VAULT_ERROR__INVALID_OUTCOME = 0x177c;
export const VAULT_ERROR__INVALID_CONFIG = 0x177d;
export const VAULT_ERROR__INVALID_AMOUNT = 0x177e;
export const VAULT_ERROR__FAUCET_LIMIT_EXCEEDED = 0x177f;
export const VAULT_ERROR__CLOSE_TIME_IN_PAST = 0x1780;
export const VAULT_ERROR__MARKET_NOT_PAST_CLOSE = 0x1781;
export const VAULT_ERROR__MARKET_ALREADY_RESOLVED = 0x1782;
export const VAULT_ERROR__INVALID_MARKET_ID = 0x1783;
export const VAULT_ERROR__INVALID_SOURCE_ID = 0x1784;
export const VAULT_ERROR__ZERO_SHARES = 0x1785;
export const VAULT_ERROR__INVALID_MINT_DECIMALS = 0x1786;
export const VAULT_ERROR__NOT_REDUCE_ONLY = 0x1787;
export const VAULT_ERROR__ALREADY_DELEVERAGED = 0x1788;
export const VAULT_ERROR__POSITION_INSOLVENT = 0x1789;
export const VAULT_ERROR__INVALID_REDUCE_ONLY_TIME = 0x178a;
export const VAULT_ERROR__CUT_NOT_LIQUIDATE = 0x178b;
export const VAULT_ERROR__OPEN_WOULD_BE_LIQUIDATABLE = 0x178c;
export const VAULT_ERROR__SNAPSHOT_OUT_OF_ORDER = 0x178d;
export const VAULT_ERROR__SNAPSHOT_FINAL = 0x178e;
export const VAULT_ERROR__SOURCE_NOT_FINAL = 0x178f;
export const VAULT_ERROR__QUOTE_MISSING = 0x1790;
export const VAULT_ERROR__QUOTE_MALFORMED = 0x1791;
export const VAULT_ERROR__QUOTE_WRONG_SIGNER = 0x1792;
export const VAULT_ERROR__QUOTE_MISMATCH = 0x1793;
export const VAULT_ERROR__QUOTE_EXPIRED = 0x1794;
export const VAULT_ERROR__QUOTE_SIZE_EXCEEDED = 0x1795;
export const VAULT_ERROR__NONCE_REUSED = 0x1796;
export const VAULT_ERROR__REDUCE_ONLY_NOT_EARLIER = 0x1797;
export const VAULT_ERROR__MARKET_STILL_OPEN = 0x1798;
export const VAULT_ERROR__CLOSING_ALREADY_FROZEN = 0x1799;
export const VAULT_ERROR__SNAPSHOT_HAS_RESULT = 0x179a;
export const VAULT_ERROR__CLOSING_NOT_FROZEN = 0x179b;
export const VAULT_ERROR__CLOSING_WINDOW_OPEN = 0x179c;
export const VAULT_ERROR__NOT_AT_RISK = 0x179d;
export const VAULT_ERROR__NEEDS_CLOSING_PROCESSING = 0x179e;
export const VAULT_ERROR__SIDE_CAP_EXCEEDED = 0x179f;
export const VAULT_ERROR__HOLD_TIME_NOT_MET = 0x17a0;
export const VAULT_ERROR__LP_BELOW_MINIMUM = 0x17a1;
export const VAULT_ERROR__LP_PRICE_OUT_OF_BAND = 0x17a2;
export const VAULT_ERROR__REDUCE_LEAVES_TOO_LITTLE = 0x17a3;
export const VAULT_ERROR__CONFIG_UP_TO_DATE = 0x17a4;
export const VAULT_ERROR__OPEN_PRICE_OUT_OF_RANGE = 0x17a5;
export const VAULT_ERROR__INVALID_BORROW_CURVE = 0x17a6;
export const VAULT_ERROR__BORROW_START_INVALID = 0x17a7;
export const VAULT_ERROR__ACCOUNT_UP_TO_DATE = 0x17a8;
export const VAULT_ERROR__FEES_EXCEED_MARGIN = 0x17a9;
export const VAULT_ERROR__INVALID_KEEPER_REWARD = 0x17aa;
export const VAULT_ERROR__INVALID_RISK_TIER = 0x17ab;

export type VaultError =
  | typeof VAULT_ERROR__ACCOUNT_UP_TO_DATE
  | typeof VAULT_ERROR__ALREADY_DELEVERAGED
  | typeof VAULT_ERROR__BORROW_START_INVALID
  | typeof VAULT_ERROR__CLOSE_TIME_IN_PAST
  | typeof VAULT_ERROR__CLOSING_ALREADY_FROZEN
  | typeof VAULT_ERROR__CLOSING_NOT_FROZEN
  | typeof VAULT_ERROR__CLOSING_WINDOW_OPEN
  | typeof VAULT_ERROR__CONFIG_UP_TO_DATE
  | typeof VAULT_ERROR__CUT_NOT_LIQUIDATE
  | typeof VAULT_ERROR__FAUCET_LIMIT_EXCEEDED
  | typeof VAULT_ERROR__FEES_EXCEED_MARGIN
  | typeof VAULT_ERROR__HOLD_TIME_NOT_MET
  | typeof VAULT_ERROR__INSUFFICIENT_POOL_LIQUIDITY
  | typeof VAULT_ERROR__INVALID_AMOUNT
  | typeof VAULT_ERROR__INVALID_BORROW_CURVE
  | typeof VAULT_ERROR__INVALID_CONFIG
  | typeof VAULT_ERROR__INVALID_KEEPER_REWARD
  | typeof VAULT_ERROR__INVALID_MARKET_ID
  | typeof VAULT_ERROR__INVALID_MINT_DECIMALS
  | typeof VAULT_ERROR__INVALID_OUTCOME
  | typeof VAULT_ERROR__INVALID_PRICE
  | typeof VAULT_ERROR__INVALID_REDUCE_ONLY_TIME
  | typeof VAULT_ERROR__INVALID_RISK_TIER
  | typeof VAULT_ERROR__INVALID_SOURCE_ID
  | typeof VAULT_ERROR__LEVERAGE_TOO_HIGH
  | typeof VAULT_ERROR__LP_BELOW_MINIMUM
  | typeof VAULT_ERROR__LP_PRICE_OUT_OF_BAND
  | typeof VAULT_ERROR__MARGIN_TOO_LOW
  | typeof VAULT_ERROR__MARKET_ALREADY_RESOLVED
  | typeof VAULT_ERROR__MARKET_CAP_EXCEEDED
  | typeof VAULT_ERROR__MARKET_CLOSED
  | typeof VAULT_ERROR__MARKET_NOT_PAST_CLOSE
  | typeof VAULT_ERROR__MARKET_NOT_RESOLVED
  | typeof VAULT_ERROR__MARKET_STILL_OPEN
  | typeof VAULT_ERROR__MATH_OVERFLOW
  | typeof VAULT_ERROR__NEEDS_CLOSING_PROCESSING
  | typeof VAULT_ERROR__NONCE_REUSED
  | typeof VAULT_ERROR__NOT_AT_RISK
  | typeof VAULT_ERROR__NOT_LIQUIDATABLE
  | typeof VAULT_ERROR__NOT_REDUCE_ONLY
  | typeof VAULT_ERROR__OPEN_PRICE_OUT_OF_RANGE
  | typeof VAULT_ERROR__OPEN_WOULD_BE_LIQUIDATABLE
  | typeof VAULT_ERROR__PAUSED
  | typeof VAULT_ERROR__POSITION_INSOLVENT
  | typeof VAULT_ERROR__QUOTE_EXPIRED
  | typeof VAULT_ERROR__QUOTE_MALFORMED
  | typeof VAULT_ERROR__QUOTE_MISMATCH
  | typeof VAULT_ERROR__QUOTE_MISSING
  | typeof VAULT_ERROR__QUOTE_SIZE_EXCEEDED
  | typeof VAULT_ERROR__QUOTE_WRONG_SIGNER
  | typeof VAULT_ERROR__REDUCE_LEAVES_TOO_LITTLE
  | typeof VAULT_ERROR__REDUCE_ONLY_NOT_EARLIER
  | typeof VAULT_ERROR__SIDE_CAP_EXCEEDED
  | typeof VAULT_ERROR__SNAPSHOT_FINAL
  | typeof VAULT_ERROR__SNAPSHOT_HAS_RESULT
  | typeof VAULT_ERROR__SNAPSHOT_OUT_OF_ORDER
  | typeof VAULT_ERROR__SOURCE_NOT_FINAL
  | typeof VAULT_ERROR__STALE_PRICE
  | typeof VAULT_ERROR__UNAUTHORIZED
  | typeof VAULT_ERROR__ZERO_SHARES;

let vaultErrorMessages: Record<VaultError, string> | undefined;
if (process.env["NODE_ENV"] !== "production") {
  vaultErrorMessages = {
    [VAULT_ERROR__ACCOUNT_UP_TO_DATE]: `The account already has the current layout`,
    [VAULT_ERROR__ALREADY_DELEVERAGED]: `Position is already fully collateralised (1x)`,
    [VAULT_ERROR__BORROW_START_INVALID]: `The borrow fee starts now or later, never in the past, and its start cannot move once set`,
    [VAULT_ERROR__CLOSE_TIME_IN_PAST]: `Market close time must be in the future`,
    [VAULT_ERROR__CLOSING_ALREADY_FROZEN]: `The closing snapshot is already frozen`,
    [VAULT_ERROR__CLOSING_NOT_FROZEN]: `No closing snapshot is frozen for this market`,
    [VAULT_ERROR__CLOSING_WINDOW_OPEN]: `Only the operator may process positions until the closing window ends`,
    [VAULT_ERROR__CONFIG_UP_TO_DATE]: `The config account already has the current layout`,
    [VAULT_ERROR__CUT_NOT_LIQUIDATE]: `In reduce-only, a position with equity left is cut to 1x, not liquidated`,
    [VAULT_ERROR__FAUCET_LIMIT_EXCEEDED]: `Daily faucet limit exceeded`,
    [VAULT_ERROR__FEES_EXCEED_MARGIN]: `The holding fee owed is more than the margin plus this deposit; add more or close the position`,
    [VAULT_ERROR__HOLD_TIME_NOT_MET]: `This position must be held for the minimum time before it can be closed`,
    [VAULT_ERROR__INSUFFICIENT_POOL_LIQUIDITY]: `Pool does not have enough free liquidity`,
    [VAULT_ERROR__INVALID_AMOUNT]: `Amount must be greater than zero`,
    [VAULT_ERROR__INVALID_BORROW_CURVE]: `The borrow curve must rise (lowest <= kink <= highest), stay within 10000 bps a day and kink below 100% utilization`,
    [VAULT_ERROR__INVALID_CONFIG]: `Invalid configuration value`,
    [VAULT_ERROR__INVALID_KEEPER_REWARD]: `The keeper reward is at most 10 devnet test USDC and at most 10% of the value liquidated`,
    [VAULT_ERROR__INVALID_MARKET_ID]: `Market id does not match sha256(source, source_id)`,
    [VAULT_ERROR__INVALID_MINT_DECIMALS]: `Mint has the wrong decimals`,
    [VAULT_ERROR__INVALID_OUTCOME]: `Invalid outcome index`,
    [VAULT_ERROR__INVALID_PRICE]: `Price must be within [0, 1] (and strictly inside it to open)`,
    [VAULT_ERROR__INVALID_REDUCE_ONLY_TIME]: `Reduce-only time must be in the future and not after the close`,
    [VAULT_ERROR__INVALID_RISK_TIER]: `The risk tier is not set, or its settings are out of range`,
    [VAULT_ERROR__INVALID_SOURCE_ID]: `Source id is empty or too long`,
    [VAULT_ERROR__LEVERAGE_TOO_HIGH]: `Leverage is outside the allowed range`,
    [VAULT_ERROR__LP_BELOW_MINIMUM]: `The LP amount out is below the signed minimum`,
    [VAULT_ERROR__LP_PRICE_OUT_OF_BAND]: `The quoted LP share price is outside what the pool's books allow`,
    [VAULT_ERROR__MARGIN_TOO_LOW]: `Margin is below the minimum`,
    [VAULT_ERROR__MARKET_ALREADY_RESOLVED]: `Market is already resolved or voided`,
    [VAULT_ERROR__MARKET_CAP_EXCEEDED]: `Per-market exposure cap exceeded`,
    [VAULT_ERROR__MARKET_CLOSED]: `Market is not open for this action`,
    [VAULT_ERROR__MARKET_NOT_PAST_CLOSE]: `Market has not reached its close time`,
    [VAULT_ERROR__MARKET_NOT_RESOLVED]: `Market is not resolved`,
    [VAULT_ERROR__MARKET_STILL_OPEN]: `New positions must have stopped before the closing snapshot is frozen`,
    [VAULT_ERROR__MATH_OVERFLOW]: `Math overflow`,
    [VAULT_ERROR__NEEDS_CLOSING_PROCESSING]: `Process this position at the closing snapshot before settling it`,
    [VAULT_ERROR__NONCE_REUSED]: `Position nonce must be higher than this trader's last one (a quote works once)`,
    [VAULT_ERROR__NOT_AT_RISK]: `This position needs no closing processing (it is fully paid)`,
    [VAULT_ERROR__NOT_LIQUIDATABLE]: `Position is not liquidatable`,
    [VAULT_ERROR__NOT_REDUCE_ONLY]: `Market is not in its reduce-only phase`,
    [VAULT_ERROR__OPEN_PRICE_OUT_OF_RANGE]: `New positions open only between the configured lowest and highest prices`,
    [VAULT_ERROR__OPEN_WOULD_BE_LIQUIDATABLE]: `This position would be liquidatable as soon as it opens: use less leverage`,
    [VAULT_ERROR__PAUSED]: `Protocol is paused: new positions are blocked`,
    [VAULT_ERROR__POSITION_INSOLVENT]: `Position equity is not positive: liquidate it instead`,
    [VAULT_ERROR__QUOTE_EXPIRED]: `The price quote has expired`,
    [VAULT_ERROR__QUOTE_MALFORMED]: `The price quote's signature check is malformed`,
    [VAULT_ERROR__QUOTE_MISMATCH]: `The signed price quote does not match this trade`,
    [VAULT_ERROR__QUOTE_MISSING]: `No signed price quote just before this instruction`,
    [VAULT_ERROR__QUOTE_SIZE_EXCEEDED]: `The trade is larger than the quoted size`,
    [VAULT_ERROR__QUOTE_WRONG_SIGNER]: `The price quote is not signed by the price signer`,
    [VAULT_ERROR__REDUCE_LEAVES_TOO_LITTLE]: `Closing this much leaves less than the minimum margin; close the whole position instead`,
    [VAULT_ERROR__REDUCE_ONLY_NOT_EARLIER]: `Reduce-only can only move earlier`,
    [VAULT_ERROR__SIDE_CAP_EXCEEDED]: `This side of the market has reached its payout cap`,
    [VAULT_ERROR__SNAPSHOT_FINAL]: `The snapshot already holds the market's result, which cannot change`,
    [VAULT_ERROR__SNAPSHOT_HAS_RESULT]: `The latest snapshot holds a result: it cannot be the closing snapshot`,
    [VAULT_ERROR__SNAPSHOT_OUT_OF_ORDER]: `A price snapshot cannot be older than the one it replaces`,
    [VAULT_ERROR__SOURCE_NOT_FINAL]: `The latest snapshot shows no final result at the source`,
    [VAULT_ERROR__STALE_PRICE]: `Price is stale or timestamped in the future`,
    [VAULT_ERROR__UNAUTHORIZED]: `Signer is not authorized`,
    [VAULT_ERROR__ZERO_SHARES]: `Position size rounds to zero shares`,
  };
}

export function getVaultErrorMessage(code: VaultError): string {
  if (process.env["NODE_ENV"] !== "production") {
    return (vaultErrorMessages as Record<VaultError, string>)[code];
  }

  return "Error message not available in production bundles.";
}

export function isVaultError<TProgramErrorCode extends VaultError>(
  error: unknown,
  transactionMessage: {
    instructions: Record<number, { programAddress: Address }>;
  },
  code?: TProgramErrorCode,
  config: { programAddress?: Address | HasAddress } = {},
): error is SolanaError<typeof SOLANA_ERROR__INSTRUCTION_ERROR__CUSTOM> &
  Readonly<{ context: Readonly<{ code: TProgramErrorCode }> }> {
  const programAddressInput = config.programAddress ?? VAULT_PROGRAM_ADDRESS;
  const programAddress =
    typeof programAddressInput === "string"
      ? programAddressInput
      : programAddressInput.address;
  return isProgramError<TProgramErrorCode>(
    error,
    transactionMessage,
    programAddress,
    code,
  );
}
