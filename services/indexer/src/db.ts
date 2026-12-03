import { mkdirSync } from "node:fs";
import path from "node:path";

export type Row = Record<string, unknown>;

export interface Db {
  readonly kind: "sqlite" | "postgres";
  exec(sql: string): Promise<void>;
  run(sql: string, params?: unknown[]): Promise<void>;
  all<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

const SCHEMA = `
create table if not exists events (
  signature text not null,
  seq integer not null,
  slot bigint not null,
  block_time bigint,
  tx_index integer,
  name text not null,
  position text,
  owner text,
  market text,
  data text not null,
  primary key (signature, seq)
);
create index if not exists events_owner on events(owner);
create index if not exists events_market on events(market);
create index if not exists events_position on events(position);
create index if not exists events_name on events(name);
create index if not exists events_slot on events(slot);
create table if not exists cursor (
  id integer primary key,
  last_signature text,
  last_slot bigint
);
create table if not exists missed (
  signature text primary key,
  slot bigint not null,
  block_time bigint,
  attempts integer not null,
  first_seen bigint not null,
  next_try bigint not null,
  last_error text
);
`;

class SqliteDb implements Db {
  readonly kind = "sqlite" as const;
  private constructor(private readonly db: import("node:sqlite").DatabaseSync) {}

  static async open(file: string): Promise<SqliteDb> {
    mkdirSync(path.dirname(file), { recursive: true });
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(file);
    db.exec("pragma journal_mode = wal; pragma synchronous = normal;");
    return new SqliteDb(db);
  }

  async exec(sql: string) {
    this.db.exec(sql);
  }

  async run(sql: string, params: unknown[] = []) {
    this.db.prepare(sql).run(...(params as never[]));
  }

  async all<T>(sql: string, params: unknown[] = []) {
    return this.db.prepare(sql).all(...(params as never[])) as T[];
  }

  async close() {
    this.db.close();
  }
}

class PgDb implements Db {
  readonly kind = "postgres" as const;
  private constructor(private readonly pool: import("pg").Pool) {}

  static async open(url: string): Promise<PgDb> {
    const pg = await import("pg");
    const pool = new pg.default.Pool({ connectionString: url, max: 5 });
    await pool.query("select 1");
    return new PgDb(pool);
  }

  private q(sql: string) {
    let i = 0;
    return sql.replace(/\?/g, () => `$${++i}`);
  }

  async exec(sql: string) {
    await this.pool.query(sql);
  }

  async run(sql: string, params: unknown[] = []) {
    await this.pool.query(this.q(sql), params);
  }

  async all<T>(sql: string, params: unknown[] = []) {
    const res = await this.pool.query(this.q(sql), params);
    return res.rows as T[];
  }

  async close() {
    await this.pool.end();
  }
}

export async function openDb(spec: string, repoRoot: string): Promise<Db> {
  const db = spec.startsWith("postgres")
    ? await PgDb.open(spec)
    : await SqliteDb.open(path.resolve(repoRoot, spec.replace(/^sqlite:/, "")));
  await db.exec(SCHEMA);
  await addBlockOrder(db);
  return db;
}

async function addBlockOrder(db: Db): Promise<void> {
  if (db.kind === "postgres") {
    await db.exec("alter table events add column if not exists tx_index integer");
  } else {
    const columns = await db.all<{ name: string }>("pragma table_info(events)");
    if (!columns.some((c) => c.name === "tx_index")) await db.exec("alter table events add column tx_index integer");
  }
  await db.exec("create index if not exists events_order on events(slot, tx_index, seq)");
}
