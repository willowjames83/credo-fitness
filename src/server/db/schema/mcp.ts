import { sql } from "drizzle-orm";
import { bigint, index, jsonb, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { user } from "./auth";

/**
 * MCP server (`/api/mcp`): personal access tokens, the OAuth 2.1 authorization server for MCP
 * clients, and the marker of records written through MCP (for the 24-hour undo window).
 *
 * Secrets are never stored: every token, code and refresh token is kept as the hex SHA-256 of
 * the high-entropy value handed to the client. Timestamps are epoch ms (like `sync_records`).
 * Every row references `user.id` with `on delete cascade`.
 */

/** `read` = read tools only; `read_write` = also the write tools. */
export type McpScope = "read" | "read_write";

/** Personal access tokens created in You → Connections. */
export const mcpTokens = pgTable(
  "mcp_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Hex SHA-256 of the full token (`credo_pat_…`). */
    tokenHash: text("token_hash").notNull().unique(),
    /** Last four characters of the token, to tell tokens apart in the list. */
    hint: text("hint").notNull(),
    scope: text("scope").$type<McpScope>().notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    lastUsedAt: bigint("last_used_at", { mode: "number" }),
    expiresAt: bigint("expires_at", { mode: "number" }),
    revokedAt: bigint("revoked_at", { mode: "number" }),
  },
  (t) => [index("mcp_tokens_user_idx").on(t.userId)],
);

/** Dynamically registered OAuth clients (RFC 7591). Public clients only (PKCE, no secret). */
export const mcpOauthClients = pgTable("mcp_oauth_clients", {
  /** The `client_id` handed to the client. */
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  clientUri: text("client_uri"),
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

/**
 * One row per approved connection (user × client). Access and refresh tokens hang off it, so
 * revoking the grant revokes every token at once.
 */
export const mcpOauthGrants = pgTable(
  "mcp_oauth_grants",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => mcpOauthClients.id, { onDelete: "cascade" }),
    scope: text("scope").$type<McpScope>().notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    lastUsedAt: bigint("last_used_at", { mode: "number" }),
    revokedAt: bigint("revoked_at", { mode: "number" }),
  },
  (t) => [index("mcp_oauth_grants_user_idx").on(t.userId)],
);

/** Authorization codes: single use, short-lived, bound to client, redirect URI and PKCE challenge. */
export const mcpOauthCodes = pgTable("mcp_oauth_codes", {
  codeHash: text("code_hash").primaryKey(),
  grantId: text("grant_id")
    .notNull()
    .references(() => mcpOauthGrants.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  resource: text("resource").notNull(),
  expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
  usedAt: bigint("used_at", { mode: "number" }),
});

/** Access (`credo_oat_…`) and refresh (`credo_ort_…`) tokens. Refresh tokens rotate on use. */
export const mcpOauthTokens = pgTable(
  "mcp_oauth_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    grantId: text("grant_id")
      .notNull()
      .references(() => mcpOauthGrants.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"access" | "refresh">().notNull(),
    resource: text("resource").notNull(),
    expiresAt: bigint("expires_at", { mode: "number" }).notNull(),
    revokedAt: bigint("revoked_at", { mode: "number" }),
  },
  (t) => [index("mcp_oauth_tokens_grant_idx").on(t.grantId)],
);

/**
 * Records created through MCP. `delete_record` may only soft-delete a record listed here for
 * the same user and less than 24 hours old, so the model can undo its own mistakes and nothing
 * else.
 */
export const mcpWrites = pgTable(
  "mcp_writes",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    collection: text("collection").notNull(),
    recordId: text("record_id").notNull(),
    /** Token id (`pat:<id>` or `oauth:<grant id>`) that created it. */
    principal: text("principal").notNull(),
    tool: text("tool").notNull(),
    createdAt: bigint("created_at", { mode: "number" })
      .notNull()
      .default(sql`(extract(epoch from now()) * 1000)::bigint`),
  },
  (t) => [primaryKey({ columns: [t.userId, t.collection, t.recordId] }), index("mcp_writes_created_idx").on(t.createdAt)],
);
