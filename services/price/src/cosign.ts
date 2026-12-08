import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  fetchEncodedAccount,
  fetchEncodedAccounts,
  assertAccountExists,
  getPublicKeyFromAddress,
  getSignatureFromTransaction,
  partiallySignTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  verifySignature,
  type Address,
  type Blockhash,
  type Instruction,
  type KeyPairSigner,
  type SignatureBytes,
} from "@solana/kit";
import { executionPrice, maxOpenNotionalUsd, sourcePaused, workFail, workOk, type DataRights, type Env, type Logger, type OutcomeMark } from "@solpred/common";
import { POOL_SNAPSHOT_ATTEMPTS, POOL_VALUATION_WORK, reconcilesWithPositions, samePoolState } from "./pool-snapshot";
import { checkWalletChanges } from "./wallet-changes";
import {
  addMarginIx,
  closePositionIx,
  decodeTransaction,
  encodeTransaction,
  faucetIx,
  decodeMaybeMarketAccount,
  decodePoolData,
  legacyLpInstruction,
  lpDepositIx,
  lpWithdrawIx,
  isTradingPhase,
  MarketStatus,
  marketPhase,
  entryMarginReason,
  entryRequirement,
  maxEntryLeverageBps,
  messageDigest,
  newPositionNonce,
  openPositionIx,
  QUOTE_CLOSE,
  QUOTE_LP_DEPOSIT,
  QUOTE_LP_WITHDRAW,
  QUOTE_OPEN,
  QUOTE_REDUCE,
  reducePositionIx,
  fetchPositions,
  findAta,
  loadPool,
  loadPosition,
  signQuote,
  sizedPrice,
  sizeQuote,
  PRICE_SCALE,
  priceFreshness,
  sendAndConfirm,
  SOURCE_NAMES,
  stalePriceMessage,
  toTransactionError,
  TransactionExpiredError,
  TransactionUnconfirmedError,
  vaultMath,
  withRisk,
  type Position,
  type Protocol,
  type SolanaRpc,
} from "@solpred/sdk";
import { EXPIRED_MESSAGE, JournalError, Submissions, type SubmissionMeta, type SubmissionStatus } from "./submissions";
import type { MarketTracker, MarketView } from "./tracker";
import { tradingEnded } from "./market-info";
import { Cached, OncePerKey } from "./once";

const LP_QUOTE_CACHE_MS = 3_000;

const centsText = (v: bigint) => `${(Number(v) / 1e4).toFixed(4).replace(/\.?0+$/, "")}¢`;

export function priceLimitError(kind: "open" | "close", price: bigint, limit: bigint): HttpError | null {
  const beyond = kind === "open" ? price > limit : price < limit;
  if (!beyond) return null;
  return new HttpError(
    409,
    `The ${kind === "open" ? "entry" : "exit"} price is now ${centsText(price)}, ${kind === "open" ? "above" : "below"} the ${centsText(limit)} you accepted. Review the new price and try again.`,
    { price: price.toString(), limit: limit.toString() },
  );
}

export function priceMovedError(quotedBase: bigint, current: bigint, quoted: bigint): HttpError {
  return new HttpError(
    409,
    `Price moved from ${centsText(quotedBase)} to ${centsText(current)} while you were signing. Review the new price and try again.`,
    { quoted: quoted.toString(), current: current.toString() },
  );
}

export function quoteExpiredError(ageSecs: number): HttpError {
  return new HttpError(409, `Quote expired: the price is ${ageSecs}s old. Try again for a new price.`);
}

export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

type Kind = "open" | "close" | "reduce" | "add_margin" | "faucet" | "lp_deposit" | "lp_withdraw";
const QUOTED: readonly Kind[] = ["open", "close", "reduce"];

type Pending = {
  id: string;
  kind: Kind;
  owner: Address;
  digest: string;
  message: Uint8Array;
  createdAt: number;
  lastValidBlockHeight: bigint;
  quoted: boolean;
  market?: Address;
  outcome?: number;
  price?: bigint;
  basePrice?: bigint;
  priceTs?: number;
  position?: Address;
};

export type SignedPriceRecord = {
  kind: Kind;
  market?: Address;
  sourceId?: string;
  outcome?: number;
  price?: string;
  priceTs?: number;
  sourceBook?: {
    bestBid: number | null;
    bestAsk: number | null;
    bidDepthUsd: number;
    markAtSubmit: string | null;
    rawMarkAtSubmit?: string | null;
  };
  owner: Address;
  position?: Address;
  signature: string;
  at: number;
};

const PENDING_TTL_MS = 90_000;
const WATCH_MS = 2_000;
const WATCH_FOR_MS = 5 * 60_000;

export type SubmitResult = { txId: string; signature: string; status: "confirmed" | "pending" };
export type TxStatus = { txId: string; status: SubmissionStatus | "unsubmitted"; signature?: string; error?: string | null };

function fmtUnits(units: bigint): string {
  return (Number(units) / 1e6).toFixed(2);
}

function metaOf(p: Pending): SubmissionMeta {
  return {
    kind: p.kind,
    owner: p.owner,
    market: p.market,
    outcome: p.outcome,
    price: p.price?.toString(),
    priceTs: p.priceTs,
    position: p.position,
  };
}

export class CoSigner {
  private readonly pending = new Map<string, Pending>();
  private readonly submitting = new OncePerKey<SubmitResult>();
  private readonly lpSummary = new Cached<Awaited<ReturnType<CoSigner["valueLpQuoteNow"]>>>(LP_QUOTE_CACHE_MS);
  readonly submissions: Submissions;
  private readonly watching = new Set<string>();
  private reconciling = false;
  private readonly perOwner = new Map<string, number[]>();
  readonly signedLog: SignedPriceRecord[] = [];
  private readonly logFile: string;

  constructor(
    private readonly rpc: SolanaRpc,
    private readonly env: Env,
    private readonly getProtocol: () => Protocol,
    private readonly priceSigner: KeyPairSigner,
    private readonly sponsor: KeyPairSigner,
    private readonly tracker: MarketTracker,
    private readonly log: Logger,
    dataDir: string,
    private readonly rights?: DataRights,
  ) {
    mkdirSync(dataDir, { recursive: true });
    this.logFile = path.join(dataDir, `signed-prices-${env.cluster}.jsonl`);
    this.submissions = new Submissions(path.join(dataDir, `submissions-${env.cluster}.jsonl`));
    if (existsSync(this.logFile)) {
      const lines = readFileSync(this.logFile, "utf8").trim().split("\n").filter(Boolean).slice(-500);
      for (const line of lines.reverse()) {
        try {
          this.signedLog.push(JSON.parse(line) as SignedPriceRecord);
        } catch {
        }
      }
    }
    setInterval(() => {
      const now = Date.now();
      for (const [id, p] of this.pending) if (now - p.createdAt > PENDING_TTL_MS) this.pending.delete(id);
      this.submissions.prune(now);
      void this.reconcile();
    }, 10_000).unref();
  }

  private get protocol(): Protocol {
    return this.getProtocol();
  }

  private rateLimit(owner: Address) {
    const now = Date.now();
    const recent = (this.perOwner.get(owner) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= 30) throw new HttpError(429, "Too many requests for this wallet, slow down");
    recent.push(now);
    this.perOwner.set(owner, recent);
  }

  private async build(
    kind: Kind,
    owner: Address,
    instructions: Instruction[],
    extra: Partial<Pending>,
  ): Promise<{ txId: string; transaction: string; expiresAt: number }> {
    this.rateLimit(owner);
    // Wallets can simulate against a different RPC at finalized commitment.
    const { value: bh } = await this.rpc.getLatestBlockhash({ commitment: "finalized" }).send();
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayer(this.sponsor.address, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
      (m) => appendTransactionMessageInstructions(instructions, m),
    );
    const tx = compileTransaction(message);
    const id = randomUUID();
    this.pending.set(id, {
      id,
      kind,
      owner,
      digest: await messageDigest(tx),
      message: new Uint8Array(tx.messageBytes),
      createdAt: Date.now(),
      lastValidBlockHeight: bh.lastValidBlockHeight,
      quoted: QUOTED.includes(kind),
      ...extra,
    });
    const ttl = QUOTED.includes(kind) ? this.env.quoteTtlSecs * 1000 : PENDING_TTL_MS;
    return { txId: id, transaction: encodeTransaction(tx), expiresAt: Date.now() + ttl };
  }

  private noop = (a: Address) => createNoopSigner(a);

  private liveMark(market: Address, outcome: number, action: "open" | "close" | "trade") {
    const view = this.tracker.get(market);
    if (!view) throw new HttpError(404, "Unknown market");
    if (this.rights && sourcePaused(this.rights, view.onchain.source)) throw new HttpError(409, this.rights.reason, { paused: true });
    const phase = marketPhase(view.onchain, Date.now() / 1000);
    if (action === "open" && phase === MarketStatus.ReduceOnly)
      throw new HttpError(409, "New positions are closed: the market is reduce-only (positions are cut to 1x before the close)");
    if (action === "open" ? phase !== MarketStatus.Active : !isTradingPhase(phase))
      throw new HttpError(409, "Market is not open");
    if (tradingEnded(view.onchain, view.info?.status, Date.now() / 1000)) {
      const source = SOURCE_NAMES[view.onchain.source] ?? "the source";
      throw new HttpError(409, `Trading on ${source} has ended for this market. Open positions are processed at the closing snapshot or settle at the result.`);
    }
    const fresh = priceFreshness(view.marks?.priceTs, this.env.quoteTtlSecs);
    if (!view.marks || fresh.stale) {
      const source = SOURCE_NAMES[view.onchain.source] ?? "the source";
      throw new HttpError(503, stalePriceMessage(source, fresh.ageSecs, action), { stale: true, priceAgeSecs: fresh.ageSecs });
    }
    const m = outcome === 0 ? view.marks.yes : view.marks.no;
    return { view, mark: m, priceTs: view.marks.priceTs };
  }

  async buildOpen(input: {
    owner: Address;
    market: Address;
    outcome: number;
    marginIn: bigint;
    leverageBps: number;
    maxPrice?: bigint;
  }) {
    const { owner, market, outcome, marginIn, leverageBps } = input;
    if (outcome !== 0 && outcome !== 1) throw new HttpError(400, "outcome must be 0 (YES) or 1 (NO)");
    const { view, mark, priceTs } = this.liveMark(market, outcome, "open");
    const cfg = withRisk(this.protocol.configData, view.onchain.riskTier);
    if (leverageBps < 10_000 || leverageBps > cfg.maxLeverageBps)
      throw new HttpError(400, `Leverage must be between 1x and ${cfg.maxLeverageBps / 10_000}x in this market`);
    if (marginIn < cfg.minMargin) throw new HttpError(400, `Minimum margin is ${Number(cfg.minMargin) / 1e6} devnet test USDC`);

    const nowSecs = Math.floor(Date.now() / 1000);
    if (BigInt(nowSecs) >= view.onchain.reduceOnlyTs)
      throw new HttpError(409, "New positions are closed: the market is reduce-only (positions are cut to 1x before the close)");
    const base = mark.openable ? executionPrice("open", mark) : null;
    if (base === null) throw new HttpError(409, `Not tradable: ${mark.reason ?? "no mark"}`);
    const price = this.sizedOpenPrice(view, mark, base, vaultMath.openAmounts(marginIn, BigInt(leverageBps), base, BigInt(cfg.openFeeBps)).shares);
    const overLimit = input.maxPrice === undefined ? null : priceLimitError("open", price, input.maxPrice);
    if (overLimit) throw overLimit;

    const o = vaultMath.openAmounts(marginIn, BigInt(leverageBps), price, BigInt(cfg.openFeeBps));
    const maint = BigInt(cfg.maintMarginBps);
    const floor = vaultMath.liqFloorOf(cfg, price);
    if (vaultMath.positionLiquidatable(o.margin, o.openFee, 0n, o.shares, price, price, 0n, maint, floor)) {
      const steps: bigint[] = [];
      for (let b = 10_000; b <= cfg.maxLeverageBps; b += 5_000) steps.push(BigInt(b));
      const best = vaultMath.maxOpenLeverageBps(steps, marginIn, price, BigInt(cfg.openFeeBps), maint, floor);
      const at = `${(Number(price) / 1e4).toFixed(1)}c`;
      throw new HttpError(
        409,
        `At ${at}, ${leverageBps / 10_000}x would be liquidated as soon as it opens.` +
          (best ? ` Use ${Number(best) / 10_000}x or less.` : ""),
      );
    }
    const [poolAccount, marketAccount] = await fetchEncodedAccounts(this.rpc, [this.protocol.pool, market] as const, { commitment: "confirmed" });
    assertAccountExists(poolAccount);
    const pool = decodePoolData(poolAccount.data);
    const onchainMarket = decodeMaybeMarketAccount(marketAccount);
    const free = pool.lpAssets - pool.reserved;
    if (o.maxPayout > free) throw new HttpError(409, "Pool cannot cover this position's max payout");
    const cap = (pool.lpAssets * BigInt(cfg.marketCapBps)) / 10_000n;
    const reserved = onchainMarket.exists ? onchainMarket.data.reserved : 0n;
    if (reserved + o.maxPayout > cap)
      throw new HttpError(409, `Market exposure cap reached (max ${(Number(cap - reserved) / 1e6).toFixed(2)} devnet test USDC payout left)`);
    if (cfg.sideCapBps > 0) {
      const sideCap = (pool.lpAssets * BigInt(cfg.sideCapBps)) / 10_000n;
      const sideReserved = onchainMarket.exists ? (onchainMarket.data.sideReserved[outcome] ?? 0n) : 0n;
      if (sideReserved + o.maxPayout > sideCap) {
        const left = sideCap > sideReserved ? sideCap - sideReserved : 0n;
        throw new HttpError(409, `${outcome === 0 ? "YES" : "NO"} exposure cap reached on this market (max ${(Number(left) / 1e6).toFixed(2)} devnet test USDC payout left on this side)`);
      }
    }
    const at = { closeTs: onchainMarket.exists ? onchainMarket.data.closeTs : view.onchain.closeTs, reserved };
    const need = entryRequirement(cfg, at, pool.lpAssets, nowSecs, marginIn, BigInt(leverageBps), price);
    if (!need.ok) {
      const steps: bigint[] = [];
      for (let b = 10_000; b <= cfg.maxLeverageBps; b += 5_000) steps.push(BigInt(b));
      const best = maxEntryLeverageBps(steps, cfg, at, pool.lpAssets, nowSecs, marginIn, price);
      const why = entryMarginReason(need, cfg, at.closeTs, nowSecs);
      throw new HttpError(
        409,
        `${leverageBps / 10_000}x needs ${Number(need.totalBps) / 100}% margin here now${why ? `, because ${why}` : ""}.` +
          (best ? ` Use ${Number(best) / 10_000}x or less.` : ""),
        { maxLeverageBps: best === null ? null : Number(best), entryMarginBps: Number(need.totalBps) },
      );
    }

    const nonce = newPositionNonce();
    const expiry = BigInt(nowSecs + this.env.quoteTtlSecs);
    const { instruction, position } = await openPositionIx(this.protocol, {
      payer: this.noop(this.sponsor.address),
      owner: this.noop(owner),
      market,
      nonce,
      outcome,
      marginIn,
      leverageBps,
      price,
      priceTs: BigInt(priceTs),
      maxNotional: o.notional,
      expiry,
    });
    const quote = await signQuote(this.priceSigner, {
      program: this.protocol.programAddress,
      action: QUOTE_OPEN,
      owner,
      market,
      position,
      outcome,
      price,
      maxSize: o.notional,
      priceTs: BigInt(priceTs),
      expiry,
    });
    const built = await this.build("open", owner, [quote, instruction], { market, outcome, price, basePrice: base, priceTs, position });
    return {
      ...built,
      price,
      priceTs,
      position,
      preview: {
        notional: o.notional,
        openFee: o.openFee,
        margin: o.margin,
        shares: o.shares,
        maxPayout: o.maxPayout,
        liquidationPrice: vaultMath.fullyPaid(o.margin, o.openFee, 0n, o.shares, price)
          ? 0n
          : vaultMath.liquidationPrice(o.margin, o.shares, price, maint, 0n, floor),
        holdingFeePerDay: (o.notional * BigInt(cfg.holdingFeeBpsPerDay)) / 10_000n,
        closeTs: view.onchain.closeTs,
      },
    };
  }

  async buildClose(input: { owner: Address; position: Address; minPrice?: bigint }) {
    const pos = await loadPosition(this.rpc, input.position).catch(() => {
      throw new HttpError(404, "Position not found (already closed?)");
    });
    if (pos.data.owner !== input.owner) throw new HttpError(403, "Not your position");
    const { mark, priceTs } = this.liveMark(pos.data.market, pos.data.outcome, "close");
    const base = mark.tradable ? executionPrice("close", mark) : null;
    if (base === null) throw new HttpError(409, `Not tradable: ${mark.reason ?? "no mark"}`);
    const q = mark.bids ? sizeQuote(mark.bids, this.env.markNotionalUsd, Number(pos.data.shares) / 1e6, this.env.maxMarkDiscount) : null;
    const price = q ? sizedPrice("close", base, q.impact) : base;
    const underLimit = input.minPrice === undefined ? null : priceLimitError("close", price, input.minPrice);
    if (underLimit) throw underLimit;
    const cfg = this.protocol.configData;
    const now = BigInt(Math.floor(Date.now() / 1000));
    const heldUntil = pos.data.openedTs + BigInt(cfg.minHoldSecs);
    if (now < heldUntil) throw new HttpError(409, `Positions are held at least ${cfg.minHoldSecs}s after opening; this one can close in ${heldUntil - now}s.`);
    const fee = vaultMath.holdingFee(pos.data.notional, BigInt(cfg.holdingFeeBpsPerDay), pos.data.lastFeeTs, now);
    const c = vaultMath.closeAmounts(
      pos.data.margin, pos.data.shares, pos.data.entryPrice, price, fee,
      BigInt(cfg.profitFeeBps), BigInt(cfg.protocolShareBps),
    );
    const expiry = now + BigInt(this.env.quoteTtlSecs);
    const instruction = await closePositionIx(this.protocol, {
      owner: this.noop(input.owner),
      position: { address: input.position, data: pos.data },
      price,
      priceTs: BigInt(priceTs),
      maxShares: pos.data.shares,
      expiry,
    });
    const quote = await signQuote(this.priceSigner, {
      program: this.protocol.programAddress,
      action: QUOTE_CLOSE,
      owner: input.owner,
      market: pos.data.market,
      position: input.position,
      outcome: pos.data.outcome,
      price,
      maxSize: pos.data.shares,
      priceTs: BigInt(priceTs),
      expiry,
    });
    const built = await this.build("close", input.owner, [quote, instruction], {
      market: pos.data.market,
      outcome: pos.data.outcome,
      price,
      basePrice: base,
      priceTs,
      position: input.position,
    });
    return {
      ...built,
      price,
      priceTs,
      preview: { pnl: c.pnl, profitFee: c.profitFee, holdingFee: c.holdingFee, toTrader: c.toTrader },
    };
  }

  async buildReduce(input: { owner: Address; position: Address; shares: bigint; minPrice?: bigint }) {
    const pos = await loadPosition(this.rpc, input.position).catch(() => {
      throw new HttpError(404, "Position not found (already closed?)");
    });
    if (pos.data.owner !== input.owner) throw new HttpError(403, "Not your position");
    if (this.protocol.configLegacy) throw new HttpError(409, "Partial closes arrive with the next program upgrade; close the whole position for now.");
    if (input.shares <= 0n || input.shares >= pos.data.shares)
      throw new HttpError(400, "Close between one share and the whole position; use Close to close all of it");
    const { mark, priceTs } = this.liveMark(pos.data.market, pos.data.outcome, "close");
    if (BigInt(priceTs) <= pos.data.lastQuoteTs)
      throw new HttpError(409, "This position already had a partial close at the current price; try again in a few seconds, after the next price update.", { retryAfterSecs: 3 });
    const base = mark.tradable ? executionPrice("close", mark) : null;
    if (base === null) throw new HttpError(409, `Not tradable: ${mark.reason ?? "no mark"}`);
    const q = mark.bids ? sizeQuote(mark.bids, this.env.markNotionalUsd, Number(input.shares) / 1e6, this.env.maxMarkDiscount) : null;
    const price = q ? sizedPrice("close", base, q.impact) : base;
    const underLimit = input.minPrice === undefined ? null : priceLimitError("close", price, input.minPrice);
    if (underLimit) throw underLimit;
    const cfg = this.protocol.configData;
    const now = BigInt(Math.floor(Date.now() / 1000));
    const heldUntil = pos.data.openedTs + BigInt(cfg.minHoldSecs);
    if (now < heldUntil) throw new HttpError(409, `Positions are held at least ${cfg.minHoldSecs}s after opening; this one can close in ${heldUntil - now}s.`);
    const [sliceMargin, sliceNotional] = vaultMath.reduceSlice(pos.data.margin, pos.data.shares, pos.data.entryPrice, pos.data.notional, input.shares);
    if (pos.data.margin - sliceMargin < cfg.minMargin)
      throw new HttpError(409, `That leaves less than the ${fmtUnits(cfg.minMargin)} devnet test USDC minimum margin; close the whole position instead.`);
    const fee = vaultMath.holdingFee(sliceNotional, BigInt(cfg.holdingFeeBpsPerDay), pos.data.lastFeeTs, now);
    const c = vaultMath.closeAmounts(sliceMargin, input.shares, pos.data.entryPrice, price, fee, BigInt(cfg.profitFeeBps), BigInt(cfg.protocolShareBps));
    if (c.pnl < -sliceMargin) throw new HttpError(409, "This position is past its bankruptcy price; close it in full instead.");
    const expiry = now + BigInt(this.env.quoteTtlSecs);
    const instruction = await reducePositionIx(this.protocol, {
      owner: this.noop(input.owner),
      position: { address: input.position, data: pos.data },
      closeShares: input.shares,
      price,
      priceTs: BigInt(priceTs),
      expiry,
    });
    const quote = await signQuote(this.priceSigner, {
      program: this.protocol.programAddress,
      action: QUOTE_REDUCE,
      owner: input.owner,
      market: pos.data.market,
      position: input.position,
      outcome: pos.data.outcome,
      price,
      maxSize: input.shares,
      priceTs: BigInt(priceTs),
      expiry,
    });
    const built = await this.build("reduce", input.owner, [quote, instruction], {
      market: pos.data.market,
      outcome: pos.data.outcome,
      price,
      basePrice: base,
      priceTs,
      position: input.position,
    });
    return { ...built, price, priceTs, preview: { pnl: c.pnl, toTrader: c.toTrader, sharesLeft: pos.data.shares - input.shares } };
  }

  async buildAddMargin(input: { owner: Address; position: Address; amount: bigint }) {
    if (input.amount <= 0n) throw new HttpError(400, "Amount must be positive");
    const pos = await loadPosition(this.rpc, input.position).catch(() => {
      throw new HttpError(404, "Position not found");
    });
    if (pos.data.owner !== input.owner) throw new HttpError(403, "Not your position");
    const instruction = await addMarginIx(this.protocol, {
      owner: this.noop(input.owner),
      position: { address: input.position, data: pos.data },
      amount: input.amount,
    });
    return this.build("add_margin", input.owner, [instruction], { position: input.position });
  }

  async faucetCreatesAccount(owner: Address): Promise<boolean> {
    const account = await fetchEncodedAccount(this.rpc, await findAta(owner, this.protocol.usdcMint));
    return !account.exists;
  }

  async lpDepositCreatesAccount(owner: Address): Promise<boolean> {
    const account = await fetchEncodedAccount(this.rpc, await findAta(owner, this.protocol.lpMint));
    return !account.exists;
  }

  async buildFaucet(input: { owner: Address; amount: bigint }) {
    const limit = this.protocol.configData.faucetDailyLimit;
    if (input.amount <= 0n || input.amount > limit)
      throw new HttpError(400, `Amount must be between 0 and ${Number(limit) / 1e6} devnet test USDC`);
    const instruction = await faucetIx(this.protocol, {
      payer: this.noop(this.sponsor.address),
      user: this.noop(input.owner),
      amount: input.amount,
    });
    return this.build("faucet", input.owner, [instruction], {});
  }

  private valuationPrice(d: Position, worst: "trader-loses" | "trader-wins"): { price: bigint; live: boolean } {
    const view = this.tracker.get(d.market);
    const m = view?.onchain;
    if (m && (m.status === MarketStatus.Settling || m.status === MarketStatus.Settled))
      return { price: m.winningOutcome === d.outcome ? PRICE_SCALE : 0n, live: true };
    if (m && m.status === MarketStatus.Voided) return { price: d.entryPrice, live: true };
    if (m && this.rights && sourcePaused(this.rights, m.source)) return { price: worst === "trader-loses" ? 0n : PRICE_SCALE, live: false };
    const fresh = view?.marks && !priceFreshness(view.marks.priceTs, this.env.quoteTtlSecs).stale;
    const side = fresh ? (d.outcome === 0 ? view.marks?.yes : view.marks?.no) : undefined;
    if (side?.mark != null) return { price: side.mark, live: true };
    return { price: worst === "trader-loses" ? 0n : PRICE_SCALE, live: false };
  }

  private async poolSnapshot() {
    for (let attempt = 0; attempt < POOL_SNAPSHOT_ATTEMPTS; attempt++) {
      const before = await loadPool(this.rpc, this.protocol.programAddress);
      const positions = await fetchPositions(this.rpc, {}, this.protocol.programAddress);
      const after = await loadPool(this.rpc, this.protocol.programAddress);
      if (samePoolState(before, after) && reconcilesWithPositions(after, positions.map((p) => p.data))) {
        workOk(POOL_VALUATION_WORK);
        return { pool: after, positions, valuedAt: Math.floor(Date.now() / 1000) };
      }
    }
    workFail(POOL_VALUATION_WORK, `no consistent pool and position read in ${POOL_SNAPSHOT_ATTEMPTS} attempts`);
    throw new HttpError(503, "The pool changed while it was being valued, so no LP price was signed. Try again in a moment.", { retryable: true });
  }

  private valuePool(snap: Awaited<ReturnType<CoSigner["poolSnapshot"]>>, direction: "deposit" | "withdraw") {
    const cfg = this.protocol.configData;
    const { pool, positions } = snap;
    const now = BigInt(snap.valuedAt);
    let adjustment = 0n;
    let unpriced = 0;
    for (const { data: d } of positions) {
      const v = this.valuationPrice(d, direction === "deposit" ? "trader-loses" : "trader-wins");
      if (!v.live) unpriced += 1;
      const fee = vaultMath.holdingFee(d.notional, BigInt(cfg.holdingFeeBpsPerDay), d.lastFeeTs, now);
      const c = vaultMath.closeAmounts(d.margin, d.shares, d.entryPrice, v.price, fee, BigInt(cfg.profitFeeBps), BigInt(cfg.protocolShareBps));
      adjustment += vaultMath.poolValueOnClose(c, BigInt(cfg.insuranceFeeBps));
    }
    const nav = pool.lpAssets + adjustment;
    const [low, high] = vaultMath.lpPriceBand(pool.lpAssets, pool.reserved, pool.totalMargin, pool.lpSupply);
    const raw = vaultMath.lpQuotePrice(nav, pool.lpSupply);
    const sharePrice = raw < low ? low : raw > high ? high : raw;
    return {
      sharePrice, nav, adjustment, unpriced, openPositions: positions.length, low, high,
      lpAssets: pool.lpAssets, lpSupply: pool.lpSupply, free: pool.free, slot: pool.slot, valuedAt: snap.valuedAt,
    };
  }

  async poolValue(direction: "deposit" | "withdraw") {
    return this.valuePool(await this.poolSnapshot(), direction);
  }

  private async lpQuote(action: number, owner: Address, size: bigint, sharePrice: bigint) {
    const nowSecs = BigInt(Math.floor(Date.now() / 1000));
    const quote = { sharePrice, priceTs: nowSecs, expiry: nowSecs + BigInt(this.env.quoteTtlSecs) };
    const ix = await signQuote(this.priceSigner, {
      program: this.protocol.programAddress,
      action,
      owner,
      market: this.protocol.pool,
      position: "11111111111111111111111111111111" as Address,
      outcome: 0,
      price: sharePrice,
      maxSize: size,
      priceTs: quote.priceTs,
      expiry: quote.expiry,
    });
    return { ix, quote };
  }

  lpQuoteSummary() {
    return this.lpSummary.get(() => this.valueLpQuoteNow());
  }

  async valueLpQuoteNow() {
    if (this.protocol.configLegacy) {
      const pool = await loadPool(this.rpc, this.protocol.programAddress);
      const book = vaultMath.lpQuotePrice(pool.lpAssets, pool.lpSupply);
      return { depositPrice: book, withdrawPrice: book, bookPrice: book, unrealized: 0n, openPositions: Number(pool.openPositions), unpriced: 0, free: pool.free, scale: vaultMath.LP_PRICE_SCALE, legacy: true };
    }
    const snap = await this.poolSnapshot();
    const deposit = this.valuePool(snap, "deposit");
    const withdraw = this.valuePool(snap, "withdraw");
    return {
      depositPrice: deposit.sharePrice,
      withdrawPrice: withdraw.sharePrice,
      bookPrice: vaultMath.lpQuotePrice(deposit.lpAssets, deposit.lpSupply),
      unrealized: deposit.adjustment,
      openPositions: deposit.openPositions,
      unpriced: deposit.unpriced,
      free: deposit.free,
      scale: vaultMath.LP_PRICE_SCALE,
      legacy: false,
      slot: deposit.slot,
      valuedAt: deposit.valuedAt,
    };
  }

  private moved(what: string, now: bigint, min: bigint): HttpError {
    return new HttpError(409, `The pool's share price moved: this ${what} now gives ${fmtUnits(now)}, under your minimum of ${fmtUnits(min)}. Review the new amount and try again.`);
  }

  async buildLpDeposit(input: { owner: Address; amount: bigint; minShares?: bigint }) {
    if (input.amount <= 0n) throw new HttpError(400, "Amount must be positive");
    if (this.protocol.configLegacy) {
      const pool = await loadPool(this.rpc, this.protocol.programAddress);
      const shares = vaultMath.lpSharesForDeposit(input.amount, pool.lpAssets, pool.lpSupply);
      if (shares <= 0n) throw new HttpError(400, "Amount is too small");
      if (input.minShares !== undefined && shares < input.minShares) throw this.moved("deposit", shares, input.minShares);
      const instruction = legacyLpInstruction(
        await lpDepositIx(this.protocol, { payer: this.noop(this.sponsor.address), owner: this.noop(input.owner), amount: input.amount }),
      );
      const built = await this.build("lp_deposit", input.owner, [instruction], {});
      return { ...built, preview: { sharePrice: vaultMath.lpQuotePrice(pool.lpAssets, pool.lpSupply), shares, minShares: input.minShares ?? shares, unpriced: 0, openPositions: Number(pool.openPositions) } };
    }
    const v = await this.poolValue("deposit");
    const shares = vaultMath.lpSharesAtPrice(input.amount, v.sharePrice);
    if (shares <= 0n) throw new HttpError(400, "Amount is too small");
    if (input.minShares !== undefined && shares < input.minShares)
      throw new HttpError(409, `The pool's share price moved: this deposit now gets ${fmtUnits(shares)} LP, under your minimum of ${fmtUnits(input.minShares)}. Review the new amount and try again.`, { shares: shares.toString() });
    const { ix, quote } = await this.lpQuote(QUOTE_LP_DEPOSIT, input.owner, input.amount, v.sharePrice);
    const instruction = await lpDepositIx(this.protocol, {
      payer: this.noop(this.sponsor.address),
      owner: this.noop(input.owner),
      amount: input.amount,
      minShares: input.minShares ?? shares,
      quote,
    });
    const built = await this.build("lp_deposit", input.owner, [ix, instruction], {});
    return { ...built, preview: { sharePrice: v.sharePrice, shares, minShares: input.minShares ?? shares, unpriced: v.unpriced, openPositions: v.openPositions } };
  }

  async buildLpWithdraw(input: { owner: Address; shares: bigint; minUsdc?: bigint }) {
    if (input.shares <= 0n) throw new HttpError(400, "Shares must be positive");
    if (this.protocol.configLegacy) {
      const pool = await loadPool(this.rpc, this.protocol.programAddress);
      const amount = vaultMath.lpAssetsForShares(input.shares, pool.lpAssets, pool.lpSupply);
      if (amount <= 0n) throw new HttpError(400, "Amount is too small");
      if (amount > pool.free) throw new HttpError(409, `The pool has ${fmtUnits(pool.free)} devnet test USDC free right now; the rest backs open positions' payouts.`);
      if (input.minUsdc !== undefined && amount < input.minUsdc) throw this.moved("withdrawal", amount, input.minUsdc);
      const instruction = legacyLpInstruction(await lpWithdrawIx(this.protocol, { owner: this.noop(input.owner), shares: input.shares }));
      const built = await this.build("lp_withdraw", input.owner, [instruction], {});
      return { ...built, preview: { sharePrice: vaultMath.lpQuotePrice(pool.lpAssets, pool.lpSupply), amount, minUsdc: input.minUsdc ?? amount, unpriced: 0, openPositions: Number(pool.openPositions) } };
    }
    const v = await this.poolValue("withdraw");
    const amount = vaultMath.lpUsdcAtPrice(input.shares, v.sharePrice);
    if (amount <= 0n) throw new HttpError(400, "Amount is too small");
    if (amount > v.free) throw new HttpError(409, `The pool has ${fmtUnits(v.free)} devnet test USDC free right now; the rest backs open positions' payouts.`);
    if (input.minUsdc !== undefined && amount < input.minUsdc)
      throw new HttpError(409, `The pool's share price moved: this withdrawal now pays ${fmtUnits(amount)} USDC, under your minimum of ${fmtUnits(input.minUsdc)}. Review the new amount and try again.`, { amount: amount.toString() });
    const { ix, quote } = await this.lpQuote(QUOTE_LP_WITHDRAW, input.owner, input.shares, v.sharePrice);
    const instruction = await lpWithdrawIx(this.protocol, { owner: this.noop(input.owner), shares: input.shares, minUsdc: input.minUsdc ?? amount, quote });
    const built = await this.build("lp_withdraw", input.owner, [ix, instruction], {});
    return { ...built, preview: { sharePrice: v.sharePrice, amount, minUsdc: input.minUsdc ?? amount, unpriced: v.unpriced, openPositions: v.openPositions } };
  }

  submit(input: { txId: string; transaction: string }): Promise<SubmitResult> {
    return this.submitting.run(input.txId, () => this.submitOnce(input));
  }

  private async submitOnce(input: { txId: string; transaction: string }): Promise<SubmitResult> {
    const p = this.pending.get(input.txId);
    if (!p) throw new HttpError(410, "Unknown or expired transaction; request a new quote");
    let tx;
    try {
      tx = decodeTransaction(input.transaction);
    } catch {
      throw new HttpError(400, "Malformed transaction");
    }
    let lastValidBlockHeight = p.lastValidBlockHeight;
    if ((await messageDigest(tx)) !== p.digest) {
      const change = checkWalletChanges(p.message, new Uint8Array(tx.messageBytes));
      if (!change.ok) throw new HttpError(400, `The wallet changed the transaction in a way we cannot accept: ${change.reason}`);
      if (change.blockhashChanged) {
        const { value: valid } = await this.rpc.isBlockhashValid(change.blockhash as Blockhash, { commitment: "confirmed" }).send();
        if (!valid) throw new HttpError(409, "The wallet used an expired blockhash; try again");
        lastValidBlockHeight = (await this.rpc.getBlockHeight({ commitment: "confirmed" }).send()) + 150n;
      }
      this.log.info("accepted wallet changes", {
        kind: p.kind,
        owner: p.owner,
        added: change.added,
        blockhashChanged: change.blockhashChanged,
        priorityFeeLamports: change.priorityFeeLamports.toString(),
      });
    }

    const ownerSig = tx.signatures[p.owner];
    if (!ownerSig) throw new HttpError(400, "Missing the owner's signature");
    const ok = await verifySignature(
      await getPublicKeyFromAddress(p.owner),
      ownerSig as SignatureBytes,
      tx.messageBytes,
    );
    if (!ok) throw new HttpError(400, "Owner signature is invalid");

    if (p.quoted && p.market !== undefined && p.outcome !== undefined && p.price !== undefined) {
      const age = Math.floor(Date.now() / 1000) - (p.priceTs ?? 0);
      if (age > this.env.quoteTtlSecs) {
        this.pending.delete(p.id);
        throw quoteExpiredError(age);
      }
      const { mark } = this.liveMark(p.market, p.outcome, p.kind === "open" ? "open" : "close");
      const current = (p.kind === "open" ? mark.openable : mark.tradable)
        ? executionPrice(p.kind === "open" ? "open" : "close", mark)
        : null;
      if (current === null) {
        this.pending.delete(p.id);
        throw new HttpError(409, `Market no longer tradable: ${mark.reason ?? ""}`);
      }
      const tolerance = (() => {
        const rel = (p.price * BigInt(this.env.slippageBps)) / 10_000n;
        const floor = PRICE_SCALE / 200n;
        return rel > floor ? rel : floor;
      })();
      const quotedBase = p.basePrice ?? p.price;
      const diff = current > quotedBase ? current - quotedBase : quotedBase - current;
      if (diff > tolerance) {
        this.pending.delete(p.id);
        throw priceMovedError(quotedBase, current, p.price);
      }
    }

    const signed = await partiallySignTransaction([this.sponsor.keyPair], tx);
    this.pending.delete(p.id);
    const signature = getSignatureFromTransaction(signed);
    try {
      this.submissions.start(p.id, signature, lastValidBlockHeight, Date.now(), metaOf(p));
    } catch (e) {
      if (!(e instanceof JournalError)) throw e;
      throw new HttpError(503, "The server couldn't record this transaction, so it wasn't sent. Request a new quote and try again.", { submitted: false });
    }

    this.watching.add(p.id);
    let handedOff = false;
    try {
      await sendAndConfirm(this.rpc, signed, { lastValidBlockHeight });
    } catch (e) {
      if (e instanceof TransactionUnconfirmedError) {
        handedOff = true;
        this.log.warn("submit outcome not known yet, watching it", { kind: p.kind, owner: p.owner, signature, err: e.message });
        void this.watch(p.id);
        return { txId: p.id, signature, status: "pending" };
      }
      const err = toTransactionError(e, signature);
      const expired = e instanceof TransactionExpiredError;
      this.finish(p.id, expired ? "expired" : "failed", expired ? EXPIRED_MESSAGE : err.message);
      this.log.warn("submit failed", { kind: p.kind, owner: p.owner, signature, err: err.message, code: err.programErrorCode, logs: err.logs?.slice(-8) });
      throw new HttpError(expired ? 409 : 422, expired ? EXPIRED_MESSAGE : err.message, {
        code: err.programErrorCode,
        logs: err.logs?.slice(-12),
        signature,
        status: expired ? "expired" : "failed",
      });
    } finally {
      if (!handedOff) this.watching.delete(p.id);
    }

    this.finish(p.id, "confirmed");
    return { txId: p.id, signature, status: "confirmed" };
  }

  async status(txId: string): Promise<TxStatus> {
    const s = (await this.resolve(txId)) ?? this.submissions.get(txId);
    if (s) return { txId, status: s.status, signature: s.signature, error: s.error };
    if (this.pending.has(txId)) return { txId, status: "unsubmitted" };
    throw new HttpError(404, "Unknown or expired transaction");
  }

  private finish(txId: string, status: "confirmed" | "failed" | "expired", error: string | null = null): void {
    const was = this.submissions.get(txId)?.status;
    const s = this.submissions.settle(txId, status, error);
    if (was === "pending" && s?.status === "confirmed" && s.meta) this.recordSubmitted(s.meta, s.signature);
  }

  private sizedOpenPrice(view: MarketView, mark: OutcomeMark, base: bigint, shares: bigint): bigint {
    const sizing = { notionalUsd: this.env.markNotionalUsd, maxMarkDiscount: this.env.maxMarkDiscount };
    const q = mark.bids ? sizeQuote(mark.bids, sizing.notionalUsd, Number(shares) / 1e6, sizing.maxMarkDiscount) : null;
    if (!q) throw new HttpError(409, "Not tradable: no book to price this size");
    if (!q.withinDepth || !q.withinLimit) {
      const max = maxOpenNotionalUsd(mark, base, sizing);
      const source = SOURCE_NAMES[view.onchain.source] ?? "source";
      throw new HttpError(409, `Too large for the ${source} book right now: up to $${max ?? 0} can open at once.`, { maxNotionalUsd: max });
    }
    const price = sizedPrice("open", base, q.impact);
    if (Number(price) / 1e6 > this.env.maxOpenPrice)
      throw new HttpError(409, `At this size the price would be ${(Number(price) / 1e4).toFixed(1)}c, above the ${Math.round(this.env.maxOpenPrice * 100)}c limit.`);
    return price;
  }

  private async resolve(txId: string) {
    try {
      const { submission, settledNow } = await this.submissions.resolve(txId, this.rpc);
      if (settledNow && submission) {
        if (submission.status === "confirmed" && submission.meta) this.recordSubmitted(submission.meta, submission.signature);
        this.log.info("submit outcome settled", { kind: submission.meta?.kind, owner: submission.meta?.owner, signature: submission.signature, status: submission.status, err: submission.error });
      }
      return submission;
    } catch {
      return undefined;
    }
  }

  private async watch(txId: string): Promise<void> {
    this.watching.add(txId);
    try {
      const until = Date.now() + WATCH_FOR_MS;
      while (Date.now() < until) {
        await new Promise((r) => setTimeout(r, WATCH_MS));
        const s = await this.resolve(txId);
        if (s && s.status !== "pending") return;
      }
      this.log.warn("submit outcome still unknown after watching it", { txId });
    } finally {
      this.watching.delete(txId);
    }
  }

  private async reconcile(): Promise<void> {
    if (this.reconciling) return;
    this.reconciling = true;
    try {
      for (const s of this.submissions.pending()) {
        if (this.watching.has(s.txId) || Date.now() - s.updatedAt < WATCH_MS) continue;
        await this.resolve(s.txId);
      }
    } finally {
      this.reconciling = false;
    }
  }

  private recordSubmitted(p: SubmissionMeta, signature: string): void {
    const view = p.market ? this.tracker.get(p.market as Address) : undefined;
    const side = view?.marks ? (p.outcome === 0 ? view.marks.yes : view.marks.no) : undefined;
    const record: SignedPriceRecord = {
      kind: p.kind as Kind,
      market: p.market as Address | undefined,
      sourceId: view?.onchain.sourceId,
      outcome: p.outcome,
      price: p.price,
      priceTs: p.priceTs,
      sourceBook: side
        ? {
            bestBid: side.bestBid,
            bestAsk: side.bestAsk,
            bidDepthUsd: Math.round(side.bidDepthUsd),
            markAtSubmit: side.mark?.toString() ?? null,
            rawMarkAtSubmit: side.rawMark?.toString() ?? null,
          }
        : undefined,
      owner: p.owner as Address,
      position: p.position as Address | undefined,
      signature,
      at: Date.now(),
    };
    this.signedLog.unshift(record);
    if (this.signedLog.length > 500) this.signedLog.length = 500;
    try {
      appendFileSync(this.logFile, `${JSON.stringify(record)}\n`);
    } catch (e) {
      this.log.warn("could not persist signed price", { err: e as Error });
    }
    this.log.info("submitted", { kind: p.kind, owner: p.owner, signature, price: p.price, market: p.market });
  }
}
