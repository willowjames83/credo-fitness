/**
 * Last-write-wins, per `(collection, id)`, on `updatedAt`.
 *
 * The incoming (client) version is stored only when there is no server row or it is strictly
 * newer. Ties keep the server row, so replaying the same push is a no-op and two devices that
 * happen to stamp the same millisecond converge on whatever the server already holds.
 *
 * The SQL in `records.ts` implements exactly this rule (`ON CONFLICT … WHERE updated_at <
 * excluded.updated_at`); this function is the reference, used by tests and in-memory callers.
 */
export function lwwWinner(
  server: { updatedAt: number } | null | undefined,
  incoming: { updatedAt: number },
): "incoming" | "server" {
  if (!server) return "incoming";
  return incoming.updatedAt > server.updatedAt ? "incoming" : "server";
}

/**
 * Collapse duplicates of the same id inside one batch: the version with the greatest
 * `updatedAt` survives (the first one on ties), as if they had been applied one after another.
 */
export function dedupeByLww<T extends { id: string; updatedAt: number }>(records: T[]): T[] {
  const byId = new Map<string, T>();
  for (const r of records) {
    const current = byId.get(r.id);
    if (lwwWinner(current, r) === "incoming") byId.set(r.id, r);
  }
  return [...byId.values()];
}
