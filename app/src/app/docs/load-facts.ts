import { PRICE_URL } from "@/lib/api";
import { asFacts, SNAPSHOT, type Facts } from "./facts";

const get = (path: string) => fetch(`${PRICE_URL}${path}`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(2500) });

async function config(): Promise<Facts> {
  try {
    const res = await get("/config");
    if (!res.ok) return SNAPSHOT;
    const date = Date.parse(res.headers.get("date") ?? "");
    const at = Math.floor((Number.isFinite(date) ? date : Date.now()) / 1000);
    return asFacts(await res.json(), at) ?? SNAPSHOT;
  } catch {
    return SNAPSHOT;
  }
}

async function backend(): Promise<Facts["backend"]> {
  try {
    const res = await get("/health");
    if (!res.ok) return undefined;
    const body: unknown = await res.json();
    if (body === null || typeof body !== "object") return undefined;
    return "work" in body ? "current" : "older";
  } catch {
    return undefined;
  }
}

export async function loadFacts(): Promise<Facts> {
  const [facts, build] = await Promise.all([config(), backend()]);
  return { ...facts, backend: build };
}
