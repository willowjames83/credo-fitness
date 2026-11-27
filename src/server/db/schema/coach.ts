import { bigint, bigserial, index, pgTable, text } from "drizzle-orm/pg-core";
import { user } from "./auth";

/**
 * One row per counted AI request (a coach message, a plan generation), for rolling 24-hour
 * quotas. Rows older than a day are pruned on write. `kind` is `"coach"` or `"plan"`.
 */
export const coachUsage = pgTable(
  "coach_usage",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
  },
  (t) => [index("coach_usage_user_kind_created_idx").on(t.userId, t.kind, t.createdAt)],
);

export type CoachUsageRow = typeof coachUsage.$inferSelect;
