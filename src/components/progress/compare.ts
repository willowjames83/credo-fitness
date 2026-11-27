/**
 * This week so far against the whole of last week, plus the activity calendar cells. Pure.
 */
import {
  addDays,
  addDaysToKey,
  calendarActivity,
  dayKey,
  isCompletedSession,
  isLive,
  proteinByDay,
  startOfIsoWeek,
  workoutVolumeKg,
  type DayKey,
  type Timestamp,
  type UserData,
} from "@/domain";

export interface WeekNumbers {
  strength: number;
  volumeKg: number;
  cardioMin: number;
  mobility: number;
  /** Average grams on logged days, or null with nothing logged. */
  proteinAvgG: number | null;
}

function weekNumbers(
  data: Pick<
    UserData,
    "workouts" | "cardioSessions" | "mobilitySessions" | "proteinEntries" | "customExercises"
  >,
  from: Timestamp,
  to: Timestamp,
): WeekNumbers {
  const inRange = (t: Timestamp) => t >= from && t <= to;
  const workouts = data.workouts.filter(
    (w) => isLive(w) && isCompletedSession(w) && inRange(w.startedAt),
  );
  const cardio = data.cardioSessions.filter((c) => isLive(c) && inRange(c.startedAt));
  const fromKey = dayKey(from);
  const toKey = dayKey(to);
  const days = [...proteinByDay(data.proteinEntries)].filter(
    ([d, g]) => d >= fromKey && d <= toKey && g > 0,
  );
  return {
    strength: workouts.length,
    volumeKg: workouts.reduce((a, w) => a + workoutVolumeKg(w, data.customExercises), 0),
    cardioMin: Math.round(cardio.reduce((a, c) => a + c.durationS, 0) / 60),
    mobility: data.mobilitySessions.filter((m) => isLive(m) && inRange(m.startedAt)).length,
    proteinAvgG: days.length ? Math.round(days.reduce((a, [, g]) => a + g, 0) / days.length) : null,
  };
}

export function weekVsLastWeek(
  data: Pick<
    UserData,
    "workouts" | "cardioSessions" | "mobilitySessions" | "proteinEntries" | "customExercises"
  >,
  asOf: Timestamp,
): { thisWeek: WeekNumbers; lastWeek: WeekNumbers } {
  const start = startOfIsoWeek(asOf);
  const prevStart = startOfIsoWeek(addDays(start, -3));
  return {
    thisWeek: weekNumbers(data, start, asOf),
    lastWeek: weekNumbers(data, prevStart, start - 1),
  };
}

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
