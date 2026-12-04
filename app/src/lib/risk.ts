import type { ConfigParamsDto, MarketDto } from "./types";

export function marketParams<T extends ConfigParamsDto | undefined>(params: T, market: Pick<MarketDto, "risk"> | undefined): T {
  if (!params || !market?.risk) return params;
  return { ...params, ...market.risk };
}
