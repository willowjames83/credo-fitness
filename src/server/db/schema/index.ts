/**
 * The whole server schema. drizzle-kit reads this file (see `drizzle.config.ts`) and the Drizzle
 * client is typed by it.
 *
 * Add a domain to the server by creating one file per area next to these and re-exporting it
 * here, then run `npm run db:generate` and commit the migration under `drizzle/`:
 *
 *   billing.ts   — entitlements (Stripe customer, plan, status, period end)      → wave 3 · I
 *   mcp.ts       — MCP tokens, OAuth clients/grants/codes, MCP write markers     → wave 3 · J (done)
 *   shares.ts    — public share links (`/s/[code]`)                              → wave 2 · G
 *   coach.ts     — coach usage counters for rate limiting / quotas
 *   growth.ts    — daily usage totals (no user reference, on purpose)
 *
 * Reference users with `text("user_id").notNull().references(() => user.id, { onDelete: "cascade" })`
 * so deleting an account removes everything (see `deleteAllUserData`).
 */
export * from "./auth";
export * from "./billing";
export * from "./sync";
export * from "./mcp";
export * from "./coach";
export * from "./shares";
export * from "./growth";
