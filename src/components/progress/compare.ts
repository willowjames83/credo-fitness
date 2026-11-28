/** The activity calendar cells (Progress's consistency grid). Pure. */
import {
  addDays,
  addDaysToKey,
  calendarActivity,
  dayKey,
  startOfIsoWeek,
  type DayKey,
  type Timestamp,
  type UserData,
} from "@/domain";

export interface ActivityCell {
  key: DayKey;
  /** 0–1; null for days after today. */
  value: number | null;
  label: string;
  current: boolean;
}

const CELL_DATE = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

/**
 * `weeks` full ISO weeks ending with the current one, column-major (Mon…Sun per week) for the
 * HeatStrip grid. A day with one session is 0.5; two or more is 1.
 */
export function activityCells(
  data: Pick<
    UserData,
    "workouts" | "cardioSessions" | "mobilitySessions" | "proteinEntries" | "customExercises"
  >,
  asOf: Timestamp,
  weeks: number,
): ActivityCell[] {
  const today = dayKey(asOf);
  const from = dayKey(addDays(startOfIsoWeek(asOf), -7 * (weeks - 1)));
  const to = addDaysToKey(from, weeks * 7 - 1);
  const act = calendarActivity(data, { from, to });
  const cells: ActivityCell[] = [];
  for (let d = from; d <= to; d = addDaysToKey(d, 1)) {
    const a = act[d]!;
    const n = a.strength + a.cardio + a.mobility;
    const parts: string[] = [];
    if (a.strength) parts.push(`${a.strength} strength`);
    if (a.cardio) parts.push(`${a.cardio} cardio`);
    if (a.mobility) parts.push(`${a.mobility} mobility`);
    const [y, m, day] = d.split("-").map(Number);
    cells.push({
      key: d,
      value: d > today ? null : Math.min(1, n / 2),
      label: `${CELL_DATE.format(new Date(y!, m! - 1, day!))}: ${parts.length ? parts.join(", ") : "rest"}`,
      current: d === today,
    });
  }
  return cells;
}
