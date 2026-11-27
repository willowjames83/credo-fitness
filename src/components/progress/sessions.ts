/**
 * One list of everything the user has done (strength workouts, cardio, mobility), for History,
 * Today's recent activity and the session detail page. Pure.
 */
import {
  CARDIO_PROTOCOLS,
  addDays,
  isCompletedSession,
  isLive,
  startOfIsoWeek,
  workoutVolumeKg,
  type CardioSession,
  type CardioType,
  type MobilitySession,
  type Timestamp,
  type UserData,
  type Workout,
} from "@/domain";

export type SessionKind = "strength" | "cardio" | "mobility";

export type SessionItem =
  | {
      kind: "strength";
      id: string;
      at: Timestamp;
      title: string;
      durationS: number | null;
      volumeKg: number;
      sets: number;
      record: Workout;
    }
  | {
      kind: "cardio";
      id: string;
      at: Timestamp;
      title: string;
      durationS: number;
      distanceM: number | null;
      record: CardioSession;
    }
  | {
      kind: "mobility";
      id: string;
      at: Timestamp;
      title: string;
      durationS: number;
      record: MobilitySession;
    };

export const CARDIO_TYPE_LABEL: Record<CardioType, string> = {
  run: "Run",
  walk: "Walk",
  hike: "Hike",
  cycle: "Ride",
  row: "Row",
  swim: "Swim",
  elliptical: "Elliptical",
  stairs: "Stairs",
  ruck: "Ruck",
  other: "Cardio",
};

const MOBILITY_LABEL: Record<MobilitySession["kind"], string> = {
  warmup: "Warm-up",
  mobility: "Mobility",
  stretch: "Stretching",
  foam_roll: "Foam rolling",
  yoga: "Yoga",
  balance: "Balance",
};

export function cardioTitle(c: CardioSession): string {
  const type = CARDIO_TYPE_LABEL[c.type];
  if (c.protocol === "free") return type;
  return `${CARDIO_PROTOCOLS[c.protocol]?.name ?? c.protocol} ${type.toLowerCase()}`;
}

export function mobilityTitle(m: MobilitySession): string {
  return m.routineName?.trim() || MOBILITY_LABEL[m.kind];
}

/** Every completed session, newest first. Active (unfinished) workouts are left out. */
export function sessionItems(
  data: Pick<UserData, "workouts" | "cardioSessions" | "mobilitySessions" | "customExercises">,
): SessionItem[] {
  const out: SessionItem[] = [];
  for (const w of data.workouts) {
    if (!isLive(w) || !isCompletedSession(w)) continue;
    out.push({
      kind: "strength",
      id: w.id,
      at: w.startedAt,
      title: w.name,
      durationS:
        w.endedAt && w.endedAt > w.startedAt ? Math.round((w.endedAt - w.startedAt) / 1000) : null,
      volumeKg: workoutVolumeKg(w, data.customExercises),
      sets: w.exercises.reduce(
        (a, e) => a + e.sets.filter((s) => s.kind === "working" && s.completedAt).length,
        0,
      ),
      record: w,
    });
  }
  for (const c of data.cardioSessions) {
    if (!isLive(c)) continue;
    out.push({
      kind: "cardio",
      id: c.id,
      at: c.startedAt,
      title: cardioTitle(c),
      durationS: c.durationS,
      distanceM: c.distanceM ?? null,
      record: c,
    });
  }
  for (const m of data.mobilitySessions) {
    if (!isLive(m)) continue;
    out.push({
      kind: "mobility",
      id: m.id,
      at: m.startedAt,
      title: mobilityTitle(m),
      durationS: m.durationS,
      record: m,
    });
  }
  return out.sort((a, b) => b.at - a.at);
}

export interface WeekGroup {
  weekStart: Timestamp;
  label: string;
  items: SessionItem[];
}

const SHORT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric" });

/** "This week", "Last week", else "17–23 Nov" (or "27 Oct – 2 Nov" across months). */
export function weekLabel(weekStart: Timestamp, asOf: Timestamp): string {
  const current = startOfIsoWeek(asOf);
  if (weekStart === current) return "This week";
  if (weekStart === startOfIsoWeek(addDays(current, -3))) return "Last week";
  const end = addDays(weekStart, 6);
  const sameMonth = new Date(weekStart).getMonth() === new Date(end).getMonth();
  const year =
    new Date(weekStart).getFullYear() !== new Date(asOf).getFullYear()
      ? ` ${new Date(end).getFullYear()}`
      : "";
  return sameMonth
    ? `${DAY.format(weekStart)}–${SHORT.format(end)}${year}`
    : `${SHORT.format(weekStart)} – ${SHORT.format(end)}${year}`;
}

/** Items (newest first) grouped by ISO week, newest week first. */
export function groupByWeek(items: readonly SessionItem[], asOf: Timestamp): WeekGroup[] {
  const groups: WeekGroup[] = [];
  for (const item of items) {
    const ws = startOfIsoWeek(item.at);
    let g = groups.find((x) => x.weekStart === ws);
    if (!g) {
      g = { weekStart: ws, label: weekLabel(ws, asOf), items: [] };
      groups.push(g);
    }
    g.items.push(item);
  }
  return groups.sort((a, b) => b.weekStart - a.weekStart);
}

export type SessionFilter = "all" | SessionKind;

export function filterSessions(
  items: readonly SessionItem[],
  filter: SessionFilter,
): SessionItem[] {
  return filter === "all" ? [...items] : items.filter((i) => i.kind === filter);
}

/** Find any session (workout, cardio or mobility) by id, including soft-deleted ones when asked. */
export function findSession(
  data: Pick<UserData, "workouts" | "cardioSessions" | "mobilitySessions" | "customExercises">,
  id: string,
): SessionItem | null {
  return sessionItems(data).find((s) => s.id === id) ?? null;
}
