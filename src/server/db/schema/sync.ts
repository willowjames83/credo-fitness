import { sql } from "drizzle-orm";
import { bigint, index, integer, jsonb, pgSequence, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { user } from "./auth";

/**
 * One global, monotonically increasing sequence for every synced write. Pulls are
 * `seq > cursor` per user. Writers for one user are serialised with an advisory lock (see
 * `src/server/records.ts`), so a user's rows always commit in `seq` order and a cursor can never
 * skip a row that commits late.
 */
export const syncSeq = pgSequence("sync_seq", { startWith: 1, increment: 1 });

/**
 * Every synced record of every user, one row per `(user, collection, id)`. `data` is the full
 * record exactly as in `src/domain/types.ts` (validated by `src/data/schemas.ts`); `updated_at`
 * and `deleted_at` mirror its `updatedAt`/`deletedAt` for last-write-wins and filtering.
 */
export const syncRecords = pgTable(
  "sync_records",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    collection: text("collection").notNull(),
    id: text("id").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
    seq: bigint("seq", { mode: "number" })
      .notNull()
      .default(sql`nextval('sync_seq')`),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.collection, t.id] }),
    index("sync_records_user_seq_idx").on(t.userId, t.seq),
  ],
);

export type SyncRecordRow = typeof syncRecords.$inferSelect;

/**
 * One row (`id = 1`) naming this database's sync "epoch": a random id created with the database
 * (migration `0004`). Clients remember it next to their cursor; a different epoch means the
 * server's data is not the data the cursor points into (a new or reset database, or a restored
 * backup after the operator rotated the epoch, see docs/DEPLOY.md), so they pull from zero and
 * push everything again.
 */
export const syncEpoch = pgTable("sync_epoch", {
  id: integer("id").primaryKey().default(1),
  epoch: text("epoch").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});
