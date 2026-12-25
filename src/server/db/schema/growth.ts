import { date, integer, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

/**
 * Usage counts: one total per UTC day, event, source and first page. Nothing here points at a
 * person, a device or an address, and there is no row per visit. See `docs/GROWTH.md`.
 */
export const growthCounters = pgTable(
  "growth_counters",
  {
    day: date("day", { mode: "string" }).notNull(),
    event: text("event").notNull(),
    source: text("source").notNull(),
    landing: text("landing").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.event, t.source, t.landing] })],
);
