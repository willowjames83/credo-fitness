import { create, put, remove, update } from "@/data/repo";
import { toast } from "@/components/ui";
import { isLive, type BodyMetric, type DayKey } from "@/domain";
import { CHECKINS, type CheckinKind } from "./kinds";

/** The live entry for a kind on a day (the latest edit), if any. */
function entryOf(metrics: readonly BodyMetric[], kind: CheckinKind, day: DayKey): BodyMetric | undefined {
  return metrics.filter((m) => isLive(m) && m.kind === kind && m.day === day).sort((a, b) => b.updatedAt - a.updatedAt)[0];
}

/** Set a day's check-in: one entry per kind and day, edited in place. */
export async function setCheckin(metrics: readonly BodyMetric[], kind: CheckinKind, day: DayKey, value: number): Promise<void> {
  const existing = entryOf(metrics, kind, day);
  if (existing) await update("bodyMetrics", existing.id, { value });
  else await create("bodyMetrics", { kind, day, value, source: "manual" });
}

/** Remove a day's check-in, with Undo. */
export async function clearCheckin(metrics: readonly BodyMetric[], kind: CheckinKind, day: DayKey): Promise<void> {
  const existing = entryOf(metrics, kind, day);
  if (!existing) return;
  await remove("bodyMetrics", existing.id);
  toast({
    title: `${CHECKINS[kind].title} entry removed`,
    action: { label: "Undo", onClick: () => void put("bodyMetrics", { ...existing, deletedAt: null }) },
  });
}
