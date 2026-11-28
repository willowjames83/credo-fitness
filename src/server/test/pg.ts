import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { closeDb, requireDb } from "../db";
import { resetEnvForTests } from "../env";

/**
 * Integration-test setup: points the server at the `credo_test` database (override with
 * `TEST_DATABASE_URL`), applies migrations, and reports whether Postgres is reachable so suites
 * can skip with a clear message instead of failing.
 */

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/credo_test";

let isolatedDatabase: string | null = null;

export async function setupTestDatabase(): Promise<boolean> {
  const probe = postgres(TEST_DATABASE_URL, { max: 1, connect_timeout: 3, onnotice: () => {} });
  try {
    await probe`select 1`;
  } catch (error) {
    console.warn(
      `\n[credo] Skipping database integration tests: Postgres is unreachable at ${TEST_DATABASE_URL.replace(/:[^:@/]+@/, ":***@")} ` +
        `(${(error as Error).message}). Start it with \`service postgresql start\`.\n`,
    );
    return false;
  } finally {
    await probe.end({ timeout: 1 }).catch(() => {});
  }

  // Each test file gets its own throwaway database, so parallel runs (other worktrees, CI shards)
  // never share rows, rate-limit buckets or migration state.
  const name = `credo_test_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
  const admin = postgres(TEST_DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    await admin.unsafe(`create database ${name}`);
  } finally {
    await admin.end({ timeout: 1 }).catch(() => {});
  }
  const url = new URL(TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  isolatedDatabase = name;

  process.env.DATABASE_URL = url.toString();
  process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret-0123";
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3202";
  resetEnvForTests();
  await migrate(requireDb(), { migrationsFolder: "drizzle" });
  return true;
}

export async function teardownTestDatabase(): Promise<void> {
  await closeDb();
  if (!isolatedDatabase) return;
  const name = isolatedDatabase;
  isolatedDatabase = null;
  const admin = postgres(TEST_DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    await admin.unsafe(`drop database if exists ${name} with (force)`);
  } catch {
    // Best effort: a leftover throwaway database is harmless.
  } finally {
    await admin.end({ timeout: 1 }).catch(() => {});
  }
}
