import { create, put, remove, update } from "@/data/repo";
import { toast } from "@/components/ui";
import { isLive, type BodyMetric, type DayKey } from "@/domain";
import { CHECKINS, type CheckinKind } from "./kinds";

/** A check-in, or the rating kept beside the hours slept. */
type StoredKind = CheckinKind | "sleep_quality";

/** The live entry for a kind on a day (the latest edit), if any. */
function entryOf(metrics: readonly BodyMetric[], kind: StoredKind, day: DayKey): BodyMetric | undefined {
  return metrics.filter((m) => isLive(m) && m.kind === kind && m.day === day).sort((a, b) => b.updatedAt - a.updatedAt)[0];
}

/** Set a day's check-in: one entry per kind and day, edited in place. */
export async function setCheckin(metrics: readonly BodyMetric[], kind: StoredKind, day: DayKey, value: number): Promise<void> {
  const existing = entryOf(metrics, kind, day);
  if (existing) await update("bodyMetrics", existing.id, { value });
  else await create("bodyMetrics", { kind, day, value, source: "manual" });
}

/** Set or clear how a night felt (1–4). */
export async function setSleepQuality(metrics: readonly BodyMetric[], day: DayKey, value: number | null): Promise<void> {
  if (value != null) return setCheckin(metrics, "sleep_quality", day, value);
  const existing = entryOf(metrics, "sleep_quality", day);
  if (existing) await remove("bodyMetrics", existing.id);
}

/** Remove a day's check-in (a night goes with its rating), with Undo. */
export async function clearCheckin(metrics: readonly BodyMetric[], kind: CheckinKind, day: DayKey): Promise<void> {
  const kinds: StoredKind[] = kind === "sleep" ? ["sleep", "sleep_quality"] : [kind];
  const entries = kinds.flatMap((k) => entryOf(metrics, k, day) ?? []);
  if (entries.length === 0) return;
  for (const e of entries) await remove("bodyMetrics", e.id);
  toast({
    title: `${CHECKINS[kind].title} entry removed`,
    action: { label: "Undo", onClick: () => entries.forEach((e) => void put("bodyMetrics", { ...e, deletedAt: null })) },
  });
}
