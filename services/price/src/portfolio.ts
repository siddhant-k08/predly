import type { Address } from "@solana/kit";
import { type fetchPositions, getPositionEncoder } from "@solpred/sdk";

type Row = { address: Address; data: string };

/** Share one confirmed account scan across all wallets, even during a slow RPC read. */
export function portfolioReader(read: () => ReturnType<typeof fetchPositions>, now = Date.now) {
  const encoder = getPositionEncoder();
  let snapshot: Promise<Map<Address, Row[]>> | undefined;
  let refreshAfter = 0;
  return async (owner: Address): Promise<Row[]> => {
    if (!snapshot || now() >= refreshAfter) {
      refreshAfter = Infinity;
      snapshot = read().then(positions => {
        const byOwner = new Map<Address, Row[]>();
        for (const { address, data } of positions) {
          const rows = byOwner.get(data.owner) ?? [];
          rows.push({ address, data: Buffer.from(encoder.encode(data)).toString("base64") });
          byOwner.set(data.owner, rows);
        }
        return byOwner;
      }).finally(() => { refreshAfter = now() + 4_000; });
    }
    return (await snapshot).get(owner) ?? [];
  };
}
