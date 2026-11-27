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

  process.env.DATABASE_URL = TEST_DATABASE_URL;
  process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test-secret-0123";
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3202";
  resetEnvForTests();
  await migrate(requireDb(), { migrationsFolder: "drizzle" });
  return true;
}

export async function teardownTestDatabase(): Promise<void> {
  await closeDb();
}
