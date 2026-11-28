import { defineConfig } from "drizzle-kit";

/**
 * drizzle-kit: `npm run db:generate` writes a SQL migration to `drizzle/` from the schema in
 * `src/server/db/schema`; `npm run db:migrate` applies pending migrations to `DATABASE_URL`.
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/credo",
  },
  strict: true,
  verbose: true,
});
