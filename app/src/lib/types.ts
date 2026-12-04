
export type OutcomeMarkDto = {
  mark: string | null;
  rawMark?: string | null;
  openPrice?: string | null;
  closePrice?: string | null;
  bestBid: number | null;
  bestAsk: number | null;
  spread: number | null;
  bidDepthUsd: number;
  tradable: boolean;
  openable: boolean;
  reason: string | null;
  maxOpenNotional?: number | null;
  bids?: [number, number][];
} | null;

export type MarketStatusName = "Active" | "ReduceOnly" | "Closed" | "Settling" | "Settled" | "Voided";

export type MarketDto = {
  address: string;
  source: number;
  sourceId: string;
  status: MarketStatusName;
  winningOutcome: number;
  closeTs: string;
  reduceOnlyTs: string;
  settleDeadline: string;
  createdTs: string;
  resolvedTs: string;
  reserved: string;
  openInterest: string;
  openPositions: number;
  riskTier?: number;
  risk?: Partial<ConfigParamsDto> | null;
  title: string;
  yesLabel: string | null;
  noLabel: string | null;
  sourceStatus: string | null;
  url: string | null;
  apiUrl: string | null;
  group: string | null;
  priceTs: number | null;
  priceAgeSecs?: number | null;
  receivedAt?: number;
  stale?: boolean;
  paused?: string | null;
  yes: OutcomeMarkDto;
  no: OutcomeMarkDto;
  error: string | null;
};

export type ConfigParamsDto = {
  maxLeverageBps: number;
  entryMarginBps: number;
  marginSteps: { withinSecs: number; marginBps: number }[];
  oiMarginStartBps: number;
  oiMarginAddonBps: number;
  maintMarginBps: number;
  openFeeBps: number;
  profitFeeBps: number;
  protocolShareBps: number;
  holdingFeeBpsPerDay: number;
  marketCapBps: number;
  maxPriceAgeSecs: number;
  settleWindowSecs: number;
  liqFloor: number;
  liqFloorEntryBps: number;
  liqTargetBps: number;
  liqPenaltyBps: number;
  liqMinRemainingBps: number;
  liqMinPartialValue: string;
  liqPartial: boolean;
  minMargin: string;
  faucetDailyLimit: string;
  sideCapBps?: number;
  minHoldSecs?: number;
  minOpenPrice?: number;
  maxOpenPrice?: number;
  paused: boolean;
};

export type ServiceConfig = {
  cluster: "localnet" | "devnet";
  rpcUrl: string;
  programId: string;
  usdcMint: string;
  lpMint: string;
  pool: string;
  vault: string;
  operator: string;
  sponsor: string;
  priceSigner?: string;
  markNotionalUsd: number;
  maxSpread: number;
  maxMarkDiscount?: number;
  features?: { reduce: boolean; lpQuote: boolean; trading?: boolean };
  dataRights?: { paused: boolean; sources: string[]; reason: string | null };
  quoteTtlSecs: number;
  slippageBps: number;
  sources?: string[];
  params: ConfigParamsDto;
};

export type PricePoint = { t: number; yes: number | null; no: number | null };

export type BuiltTx = { txId: string; transaction: string; expiresAt: number };

export type OpenQuote = BuiltTx & {
  price: string;
  priceTs: number;
  position: string;
  preview: {
    notional: string;
    openFee: string;
    margin: string;
    shares: string;
    maxPayout: string;
    liquidationPrice: string;
    holdingFeePerDay: string;
    closeTs: string;
  };
};

export type PositionHistoryDto = {
  position: string;
  lastSlot?: number;
  market: string;
  status: "open" | "closed" | "liquidated" | "won" | "lost" | "voided";
  outcome?: number;
  shares?: string;
  entryPrice?: string;
  exitPrice?: string | null;
  notional?: string;
  marginIn?: string;
  marginAdded: string;
  openFee?: string;
  leverageBps?: number;
  pnl?: string;
  payout?: string;
  profitFee?: string;
  holdingFee?: string;
  openedAt?: number | null;
  closedAt?: number | null;
  openSignature?: string;
  closeSignature?: string;
  partialLiquidations?: number;
  lastPartialClosePrice?: string;
  penalties?: string;
  cutAt?: number | null;
  cutPrice?: string;
  sharesAfterCut?: string;
  cutPnl?: string;
  reduces?: number;
  reducedPayout?: string;
  reducedPnl?: string;
  lastReducePrice?: string;
  sharesLeft?: string;
  cutFees?: string;
  cutSignature?: string;
  closing?: "cut" | "closed";
  unpaidLoss?: string;
};

export type PoolHistoryPoint = {
  t: number | null;
  lpAssets: string;
  reserved: string;
  lpSupply: string;
  sharePrice: number;
};

export type StatsDto = {
  volume: string;
  opens: number;
  closes: number;
  liquidations: number;
  settlements: number;
  fees: string;
  penalties?: string;
  traderPnl: string;
};

export type TradeEventDto = {
  signature: string;
  slot: number;
  time: number | null;
  name: string;
  position: string | null;
  owner: string | null;
  market: string | null;
  data: Record<string, string | number | boolean | null>;
};

export type SignedPriceDto = {
  kind: "open" | "close" | "add_margin" | "faucet" | "lp_deposit" | "lp_withdraw";
  market?: string;
  sourceId?: string;
  outcome?: number;
  price?: string;
  priceTs?: number;
  sourceBook?: { bestBid: number | null; bestAsk: number | null; bidDepthUsd: number; markAtSubmit: string | null };
  owner: string;
  position?: string;
  signature: string;
  at: number;
};

export type LpQuoteDto = {
  depositPrice: string;
  withdrawPrice: string;
  bookPrice: string;
  unrealized: string;
  openPositions: number;
  unpriced: number;
  free: string;
  scale: string;
};
