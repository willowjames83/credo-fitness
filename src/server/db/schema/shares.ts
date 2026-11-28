import { sql } from "drizzle-orm";
import { bigint, index, integer, jsonb, pgTable, text } from "drizzle-orm/pg-core";
import { user } from "./auth";

/**
 * Public share links (`/s/[code]`). `data` is a self-contained snapshot (a workout summary or a
 * program, validated by `src/server/share/schema.ts`), never a pointer into private records.
 * Revoking sets `revoked_at`; the row stays so the code is never reissued.
 */
export const shares = pgTable(
  "shares",
  {
    code: text("code").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    viewCount: integer("view_count").notNull().default(sql`0`),
    revokedAt: bigint("revoked_at", { mode: "number" }),
  },
  (t) => [index("shares_user_created_idx").on(t.userId, t.createdAt)],
);

export type ShareRow = typeof shares.$inferSelect;
