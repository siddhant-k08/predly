import {
  assertAccountExists,
  fetchEncodedAccount,
  getAddressEncoder,
  getBase58Decoder,
  getBase64Encoder,
  type Account,
  type EncodedAccount,
  type MaybeAccount,
  type MaybeEncodedAccount,
  type ReadonlyUint8Array,
  type Address,
  type GetAccountInfoApi,
  type GetMultipleAccountsApi,
  type GetProgramAccountsApi,
  type Rpc,
} from "@solana/kit";
import { getMintDecoder } from "@solana-program/token";
import { getProtocolAddresses, type ProtocolAddresses } from "./addresses";
import { POSITION_MARKET_OFFSET, POSITION_OWNER_OFFSET } from "./constants";
import {
  decodeMarket,
  getConfigDecoder,
  getConfigSize,
  getMarketDecoder,
  getPoolDecoder,
  getPoolSize,
  getPositionDecoder,
  getPositionSize,
  getMarketDiscriminatorBytes,
  getPositionDiscriminatorBytes,
  VAULT_PROGRAM_ADDRESS,
  type Config,
  type Market,
  type Pool,
  type Position,
} from "./generated";

type ReadRpc = Rpc<GetAccountInfoApi & GetMultipleAccountsApi & GetProgramAccountsApi>;

export type Protocol = ProtocolAddresses & {
  usdcMint: Address;
  operator: Address;
  admin: Address;
  treasury: Address;
  config: Address;
  configData: Config;
  configLegacy: boolean;
  configOutdated: boolean;
};

const CONFIG_SIZE_WITH_REDUCE = 276;

function padTo(data: ReadonlyUint8Array, size: number): ReadonlyUint8Array {
  if (data.length >= size) return data;
  const padded = new Uint8Array(size);
  padded.set(data);
  return padded;
}

export function decodeConfigData(data: ReadonlyUint8Array): Config {
  return getConfigDecoder().decode(padTo(data, getConfigSize()));
}

export function decodePoolData(data: ReadonlyUint8Array): Pool {
  return getPoolDecoder().decode(padTo(data, getPoolSize()));
}

export function decodePositionData(data: ReadonlyUint8Array): Position {
  return getPositionDecoder().decode(padTo(data, getPositionSize()));
}

export const MARKET_SIZE = 266;

export function decodeMarketData(data: ReadonlyUint8Array): Market {
  return getMarketDecoder().decode(padTo(data, MARKET_SIZE));
}

export function decodeMarketAccount(account: EncodedAccount): Account<Market> {
  return decodeMarket({ ...account, data: padTo(account.data, MARKET_SIZE) });
}

export function decodeMaybeMarketAccount(account: MaybeEncodedAccount): MaybeAccount<Market> {
  return account.exists ? { ...decodeMarketAccount(account), exists: true } : account;
}

export async function fetchMarketAccount(rpc: Rpc<GetAccountInfoApi>, address: Address): Promise<Account<Market>> {
  const account = await fetchEncodedAccount(rpc, address, { commitment: "confirmed" });
  assertAccountExists(account);
  return decodeMarketAccount(account);
}

export async function fetchPoolData(rpc: Rpc<GetAccountInfoApi>, address: Address): Promise<Pool> {
  const account = await fetchEncodedAccount(rpc, address);
  assertAccountExists(account);
  return decodePoolData(account.data);
}

export async function loadMaybePosition(rpc: Rpc<GetAccountInfoApi>, address: Address): Promise<MaybeAccount<Position>> {
  const account = await fetchEncodedAccount(rpc, address);
  if (!account.exists) return account;
  return { ...account, data: decodePositionData(account.data) };
}

export async function loadPosition(rpc: Rpc<GetAccountInfoApi>, address: Address): Promise<Account<Position>> {
  const account = await loadMaybePosition(rpc, address);
  assertAccountExists(account);
  return account;
}

export async function loadProtocol(
  rpc: Rpc<GetAccountInfoApi & GetMultipleAccountsApi>,
  programAddress: Address = VAULT_PROGRAM_ADDRESS,
): Promise<Protocol> {
  const addrs = await getProtocolAddresses(programAddress);
  const account = await fetchEncodedAccount(rpc, addrs.config);
  assertAccountExists(account);
  const configData = decodeConfigData(account.data);
  return {
    ...addrs,
    usdcMint: configData.usdcMint,
    operator: configData.operator,
    admin: configData.admin,
    treasury: configData.treasury,
    configData,
    configLegacy: account.data.length < CONFIG_SIZE_WITH_REDUCE,
    configOutdated: account.data.length < getConfigSize(),
  };
}

export type PoolSnapshot = Pool & {
  lpSupply: bigint;
  vaultBalance: bigint;
  free: bigint;
  slot: bigint;
};

export async function loadPool(
  rpc: Rpc<GetAccountInfoApi & GetMultipleAccountsApi>,
  programAddress: Address = VAULT_PROGRAM_ADDRESS,
): Promise<PoolSnapshot> {
  const addrs = await getProtocolAddresses(programAddress);
  const { context, value } = await rpc
    .getMultipleAccounts([addrs.pool, addrs.lpMint, addrs.vault], { encoding: "base64", commitment: "confirmed" })
    .send();
  const [pool, lpMint, vault] = value.map((account) => (account ? getBase64Encoder().encode(account.data[0]) : null));
  if (!pool) throw new Error(`pool account ${addrs.pool} not found`);
  if (!lpMint) throw new Error(`LP mint ${addrs.lpMint} not found`);
  return poolSnapshot(pool, lpMint, vault ?? null, context.slot);
}

export function poolSnapshot(
  pool: ReadonlyUint8Array,
  lpMint: ReadonlyUint8Array,
  vault: ReadonlyUint8Array | null,
  slot: bigint,
): PoolSnapshot {
  const data = decodePoolData(pool);
  const lpSupply = getMintDecoder().decode(lpMint).supply;
  const vaultBalance = vault ? new DataView(vault.buffer, vault.byteOffset).getBigUint64(64, true) : 0n;
  return { ...data, lpSupply, vaultBalance, free: data.lpAssets - data.reserved, slot };
}

export function tokenAmount(account: ReadonlyUint8Array): bigint {
  if (account.length < 72) return 0n;
  return new DataView(account.buffer, account.byteOffset).getBigUint64(64, true);
}

function base58(bytes: ReadonlyUint8Array): string {
  return getBase58Decoder().decode(bytes);
}

async function programAccounts(
  rpc: Rpc<GetProgramAccountsApi>,
  programAddress: Address,
  filters: { offset: bigint; bytes: string }[],
) {
  const res = await rpc
    .getProgramAccounts(programAddress, {
      encoding: "base64",
      commitment: "confirmed",
      filters: filters.map((f) => ({
        memcmp: { offset: f.offset, bytes: f.bytes as never, encoding: "base58" as const },
      })),
    })
    .send();
  return res as unknown as readonly {
    pubkey: Address;
    account: { data: [string, string]; lamports: bigint; owner: Address; executable: boolean; space: bigint };
  }[];
}

function toEncodedAccount(pubkey: Address, account: { data: [string, string]; lamports: bigint; owner: Address; executable: boolean; space: bigint }) {
  return {
    address: pubkey,
    data: getBase64Encoder().encode(account.data[0]),
    executable: account.executable,
    lamports: account.lamports,
    programAddress: account.owner,
    space: account.space,
    exists: true as const,
  };
}

export async function fetchAllMarkets(
  rpc: Rpc<GetProgramAccountsApi>,
  programAddress: Address = VAULT_PROGRAM_ADDRESS,
): Promise<Account<Market>[]> {
  const rows = await programAccounts(rpc, programAddress, [
    { offset: 0n, bytes: base58(getMarketDiscriminatorBytes()) },
  ]);
  return rows.map((r) => decodeMarketAccount(toEncodedAccount(r.pubkey, r.account) as never));
}

export async function fetchPositions(
  rpc: Rpc<GetProgramAccountsApi>,
  opts: { owner?: Address; market?: Address } = {},
  programAddress: Address = VAULT_PROGRAM_ADDRESS,
): Promise<Account<Position>[]> {
  const enc = getAddressEncoder();
  const filters = [{ offset: 0n, bytes: base58(getPositionDiscriminatorBytes()) }];
  if (opts.owner) filters.push({ offset: POSITION_OWNER_OFFSET, bytes: base58(enc.encode(opts.owner)) });
  if (opts.market) filters.push({ offset: POSITION_MARKET_OFFSET, bytes: base58(enc.encode(opts.market)) });
  const rows = await programAccounts(rpc, programAddress, filters);
  return rows.map((r) => {
    const account = toEncodedAccount(r.pubkey, r.account) as unknown as Account<ReadonlyUint8Array>;
    return { ...account, data: decodePositionData(account.data) };
  });
}

export async function fetchOldLayoutPositions(
  rpc: Rpc<GetProgramAccountsApi>,
  programAddress: Address = VAULT_PROGRAM_ADDRESS,
): Promise<Address[]> {
  const rows = await programAccounts(rpc, programAddress, [{ offset: 0n, bytes: base58(getPositionDiscriminatorBytes()) }]);
  return rows.filter((r) => Number(r.account.space) < getPositionSize()).map((r) => r.pubkey);
}

export async function fetchOldLayoutMarkets(
  rpc: Rpc<GetProgramAccountsApi>,
  programAddress: Address = VAULT_PROGRAM_ADDRESS,
): Promise<Address[]> {
  const rows = await programAccounts(rpc, programAddress, [{ offset: 0n, bytes: base58(getMarketDiscriminatorBytes()) }]);
  return rows.filter((r) => Number(r.account.space) < MARKET_SIZE).map((r) => r.pubkey);
}

export async function poolLayoutCurrent(rpc: Rpc<GetAccountInfoApi>, pool: Address): Promise<boolean> {
  const account = await fetchEncodedAccount(rpc, pool);
  assertAccountExists(account);
  return account.data.length >= getPoolSize();
}

export async function fetchTokenBalance(
  rpc: Rpc<GetAccountInfoApi>,
  tokenAccount: Address,
): Promise<bigint> {
  const { value } = await rpc
    .getAccountInfo(tokenAccount, { encoding: "base64", commitment: "confirmed" })
    .send();
  return value ? tokenAmount(getBase64Encoder().encode(value.data[0])) : 0n;
}
