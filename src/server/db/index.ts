import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getEnv } from "../env";
import * as schema from "./schema";

/**
 * Lazy Postgres + Drizzle singleton.
 *
 * - Nothing connects at import time; the first `getDb()` call opens the pool. With no
 *   `DATABASE_URL`, `getDb()` returns `null` (callers answer 503 `accounts_disabled`).
 * - Cached on `globalThis` so dev hot reloads reuse one pool instead of leaking connections.
 * - Small pool and short idle timeout, which suits serverless (one instance, few concurrent
 *   requests) as well as a long-running server. Point `DATABASE_URL` at a pooler (PgBouncer,
 *   Neon/Supabase pooled URL) in serverless production; `prepare: false` keeps that working.
 */

export type Database = PostgresJsDatabase<typeof schema>;
/** A transaction handle (same API as `Database`). */
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

interface Holder {
  url: string;
  client: postgres.Sql;
  db: Database;
}

const globalForDb = globalThis as typeof globalThis & { __credoDb?: Holder };

export function getDb(): Database | null {
  const url = getEnv().DATABASE_URL;
  if (!url) return null;
  const existing = globalForDb.__credoDb;
  if (existing && existing.url === url) return existing.db;
  const client = postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
    onnotice: () => {},
  });
  const db = drizzle(client, { schema });
  globalForDb.__credoDb = { url, client, db };
  return db;
}

/** Like `getDb()` but throws when the database is not configured (scripts, tests). */
export function requireDb(): Database {
  const db = getDb();
  if (!db) throw new Error("DATABASE_URL is not set.");
  return db;
}

/** Close the pool (tests, scripts). The next `getDb()` reconnects. */
export async function closeDb(): Promise<void> {
  const holder = globalForDb.__credoDb;
  globalForDb.__credoDb = undefined;
  if (holder) await holder.client.end({ timeout: 5 });
}

export { schema };
