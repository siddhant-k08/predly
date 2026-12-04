import assert from "node:assert/strict";
import { test } from "node:test";
import { getEnv } from "./env";

test("the RPC address served to browsers is never the private one the services use", () => {
  const saved = { CLUSTER: process.env.CLUSTER, RPC_URL: process.env.RPC_URL, PUBLIC_RPC_URL: process.env.PUBLIC_RPC_URL };
  try {
    Object.assign(process.env, { CLUSTER: "devnet", RPC_URL: "https://rpc.example/?api-key=not-for-browsers" });
    delete process.env.PUBLIC_RPC_URL;
    const env = getEnv();
    assert.equal(env.rpcUrl, "https://rpc.example/?api-key=not-for-browsers");
    assert.equal(env.publicRpcUrl, "https://api.devnet.solana.com", "without PUBLIC_RPC_URL, the cluster's public endpoint");
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
