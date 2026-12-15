import { Pool, type PoolClient } from "pg";
import { AsyncLocalStorage } from "node:async_hooks";
import type { NeonQueryFunction } from "@neondatabase/serverless";
import { DatabaseNotConfigured } from "./errors";

export type Row = Record<string, unknown>;
export type Sql = NeonQueryFunction<false, false>;
export function rows<T = Row>(r: unknown): T[] {
  return r as T[];
}
export function first<T = Row>(r: unknown): T | undefined {
  return (r as T[])[0];
}
const scope = new AsyncLocalStorage<PoolClient>();
let pool: Pool | undefined;
let override: Sql | null = null;
export function __setSqlForTests(sql: Sql | null) {
  if (process.env.NODE_ENV !== "test")
    throw new Error("Test-only SQL override");
  override = sql;
}
export function isDbConfigured() {
  return !!process.env.DATABASE_URL;
}
export function database() {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new DatabaseNotConfigured();
  const url = new URL(connectionString);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!local) url.searchParams.set("sslmode", "verify-full");
  pool = new Pool({
    connectionString: url.toString(),
    max: 4,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 6000,
    allowExitOnIdle: true,
  });
  pool.on("error", () => console.error("PostgreSQL idle connection closed"));
  return pool;
}
// SET LOCAL works with transaction poolers. Never fall back to shared public tables.
export async function transaction<T>(fn: (sql: Sql) => Promise<T>): Promise<T> {
  if (override || scope.getStore()) return fn(getSql());
  const c = await database().connect();
  try {
    await c.query("BEGIN");
    await c.query("SET LOCAL search_path TO upi_saas");
    await c.query("SET LOCAL statement_timeout = '12s'");
    const value = await scope.run(c, () => fn(getSql()));
    const commit = await c.query("COMMIT");
    if (commit.command !== "COMMIT") throw new Error("Transaction rolled back");
    return value;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
async function query(text: string, values: unknown[] = []): Promise<Row[]> {
  const c = scope.getStore();
  if (!c) return transaction(() => query(text, values));
  return (await c.query(text, values)).rows;
}
const tag = Object.assign(
  (parts: TemplateStringsArray, ...values: unknown[]) =>
    query(
      parts.reduce((s, p, i) => s + "$" + i + p),
      values,
    ),
  { query },
);
export function getSql(): Sql {
  if (override) return override;
  if (!isDbConfigured()) throw new DatabaseNotConfigured();
  return tag as unknown as Sql;
}
export async function withDb<T>(fn: (sql: Sql) => Promise<T>): Promise<T> {
  return fn(getSql());
}

// Detached callbacks must never reuse a released transaction client.
export const outsideTransaction = <T>(fn: () => Promise<T>) => scope.exit(fn);
