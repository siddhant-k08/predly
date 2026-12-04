import { isSolanaError, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR } from "@solana/kit";

export function readableError(e: unknown): string {
  if (isSolanaError(e, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR)) {
    const status = e.context.statusCode;
    return status === 429
      ? "The Solana RPC is limiting requests from this network (HTTP 429). Try again in a moment."
      : `The Solana RPC answered HTTP ${status}. Try again in a moment.`;
  }
  return e instanceof Error ? e.message : "This is usually a network hiccup.";
}
