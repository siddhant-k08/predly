import { getAddressEncoder, signBytes, type Address, type Instruction, type KeyPairSigner } from "@solana/kit";

export const QUOTE_DOMAIN = new TextEncoder().encode("solpred:quote:v1");
export const QUOTE_OPEN = 0;
export const QUOTE_CLOSE = 1;
export const QUOTE_LP_DEPOSIT = 2;
export const QUOTE_LP_WITHDRAW = 3;
export const QUOTE_REDUCE = 4;
export const ED25519_PROGRAM_ADDRESS = "Ed25519SigVerify111111111111111111111111111" as Address;

export type PriceQuote = {
  program: Address;
  action: number;
  owner: Address;
  market: Address;
  position: Address;
  outcome: number;
  price: bigint;
  maxSize: bigint;
  priceTs: bigint;
  expiry: bigint;
};

export function quoteMessage(q: PriceQuote): Uint8Array {
  const enc = getAddressEncoder();
  const out = new Uint8Array(QUOTE_DOMAIN.length + 32 * 4 + 2 + 8 * 4);
  const view = new DataView(out.buffer);
  let at = 0;
  const put = (bytes: ArrayLike<number>) => {
    out.set(bytes, at);
    at += bytes.length;
  };
  put(QUOTE_DOMAIN);
  put(enc.encode(q.program));
  out[at++] = q.action;
  put(enc.encode(q.owner));
  put(enc.encode(q.market));
  put(enc.encode(q.position));
  out[at++] = q.outcome;
  view.setBigUint64(at, q.price, true);
  view.setBigUint64(at + 8, q.maxSize, true);
  view.setBigInt64(at + 16, q.priceTs, true);
  view.setBigInt64(at + 24, q.expiry, true);
  return out;
}

const THIS_INSTRUCTION = 0xffff;

export function ed25519Instruction(publicKey: ArrayLike<number>, signature: ArrayLike<number>, message: Uint8Array): Instruction {
  const keyAt = 16;
  const sigAt = 48;
  const msgAt = 112;
  const data = new Uint8Array(msgAt + message.length);
  const view = new DataView(data.buffer);
  data[0] = 1;
  const offsets = [sigAt, THIS_INSTRUCTION, keyAt, THIS_INSTRUCTION, msgAt, message.length, THIS_INSTRUCTION];
  offsets.forEach((v, i) => view.setUint16(2 + 2 * i, v, true));
  data.set(publicKey, keyAt);
  data.set(signature, sigAt);
  data.set(message, msgAt);
  return { programAddress: ED25519_PROGRAM_ADDRESS, data };
}

export async function signQuote(signer: KeyPairSigner, q: PriceQuote): Promise<Instruction> {
  const message = quoteMessage(q);
  const signature = await signBytes(signer.keyPair.privateKey, message);
  return ed25519Instruction(getAddressEncoder().encode(signer.address), signature, message);
}
