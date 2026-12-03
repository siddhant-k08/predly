
export const PRICE_SCALE = 1_000_000n;
export const BPS = 10_000n;
export const SECONDS_PER_DAY = 86_400n;
export const USDC_DECIMALS = 6;
export const USD = 1_000_000n;
export const SHARE = 1_000_000n;

export const VIRTUAL_LP_SHARES = 1_000_000n;
export const VIRTUAL_LP_ASSETS = 1_000_000n;
export const MAX_HOLDING_FEE_ELAPSED_SECS = 10n * 365n * SECONDS_PER_DAY;
export const MAX_FUTURE_PRICE_SKEW_SECS = 60n;
export const MAX_SOURCE_ID_LEN = 64;

export const OUTCOME_YES = 0;
export const OUTCOME_NO = 1;
export const OUTCOME_NAMES = ["YES", "NO"] as const;
export const NO_OUTCOME = 255;

export const SOURCE_POLYMARKET = 0;
export const SOURCE_KALSHI = 1;
export const SOURCE_MANUAL = 2;
export const SOURCE_NAMES: Record<number, string> = {
  [SOURCE_POLYMARKET]: "Polymarket",
  [SOURCE_KALSHI]: "Kalshi",
  [SOURCE_MANUAL]: "Test fixture",
};

export const POSITION_OWNER_OFFSET = 8n;
export const POSITION_MARKET_OFFSET = 40n;
