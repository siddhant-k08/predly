import { createLogger, every, getEnv, REPO_ROOT } from "@solpred/common";
import { createRpc } from "@solpred/sdk";
import { createApi } from "./api";
import { openDb } from "./db";
import { Ingestor } from "./ingest";

const log = createLogger("indexer");

async function main() {
  const env = getEnv();
  const spec = process.env.INDEXER_DB ?? `sqlite:data/indexer-${env.cluster}.sqlite`;
  const db = await openDb(spec, REPO_ROOT);
  const rpc = createRpc(env.rpcUrl);
  const ingestor = new Ingestor(rpc, db, env.programId, log);

  await ingestor.syncOnce();
  const pollMs = Number(process.env.INDEXER_POLL_MS ?? 2_000);
  every(pollMs, async () => {
    await ingestor.syncOnce();
  }, log, "sync", pollMs);

  const app = await createApi(db);
  await app.listen({ port: env.indexerPort, host: "0.0.0.0" });
  log.info("indexer listening", { port: env.indexerPort, db: db.kind, program: env.programId });
}

main().catch((e) => {
  log.error("fatal", { err: e as Error });
  process.exit(1);
});
