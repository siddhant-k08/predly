import {
  assertAccountExists,
  fetchEncodedAccount,
  getAddressEncoder,
  getBase58Decoder,
  getBase64Encoder,
  type Account,
  type ReadonlyUint8Array,
  type Address,
  type GetAccountInfoApi,
  type GetMultipleAccountsApi,
  type GetProgramAccountsApi,
  type Rpc,
} from "@solana/kit";
import { fetchMint } from "@solana-program/token";
import { getProtocolAddresses, type ProtocolAddresses } from "./addresses";
import { POSITION_MARKET_OFFSET, POSITION_OWNER_OFFSET } from "./constants";
import {
  decodeMarket,
  decodePosition,
  fetchPool,
  getConfigDecoder,
  getConfigSize,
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
};

export function decodeConfigData(data: ReadonlyUint8Array): Config {
  const size = getConfigSize();
  if (data.length >= size) return getConfigDecoder().decode(data);
  const padded = new Uint8Array(size);
  padded.set(data);
  return getConfigDecoder().decode(padded);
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
    configLegacy: account.data.length < getConfigSize(),
  };
}

export type PoolSnapshot = Pool & {
  lpSupply: bigint;
  vaultBalance: bigint;
  free: bigint;
};

export async function loadPool(
  rpc: Rpc<GetAccountInfoApi & GetMultipleAccountsApi>,
  programAddress: Address = VAULT_PROGRAM_ADDRESS,
): Promise<PoolSnapshot> {
  const addrs = await getProtocolAddresses(programAddress);
  const pool = await fetchPool(rpc, addrs.pool);
  const lpMint = await fetchMint(rpc, addrs.lpMint);
  const { value } = await rpc
    .getAccountInfo(addrs.vault, { encoding: "base64", commitment: "confirmed" })
    .send();
  let vaultBalance = 0n;
  if (value) {
    const bytes = getBase64Encoder().encode(value.data[0]);
    vaultBalance = new DataView(bytes.buffer, bytes.byteOffset).getBigUint64(64, true);
  }
  return {
    ...pool.data,
    lpSupply: lpMint.data.supply,
    vaultBalance,
    free: pool.data.lpAssets - pool.data.reserved,
  };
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
  return rows.map((r) => decodeMarket(toEncodedAccount(r.pubkey, r.account) as never) as Account<Market>);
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
  return rows.map(
    (r) => decodePosition(toEncodedAccount(r.pubkey, r.account) as never) as Account<Position>,
  );
}

export async function fetchTokenBalance(
  rpc: Rpc<GetAccountInfoApi>,
  tokenAccount: Address,
): Promise<bigint> {
  const { value } = await rpc
    .getAccountInfo(tokenAccount, { encoding: "base64", commitment: "confirmed" })
    .send();
  if (!value) return 0n;
  const bytes = getBase64Encoder().encode(value.data[0]);
  if (bytes.length < 72) return 0n;
  return new DataView(bytes.buffer, bytes.byteOffset).getBigUint64(64, true);
}
