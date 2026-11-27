import { describe, expect, it } from "vitest";
import {
  addDays,
  startOfIsoWeek,
  type CardioSession,
  type MobilitySession,
  type Workout,
} from "@/domain";
import {
  cardioTitle,
  filterSessions,
  findSession,
  groupByWeek,
  sessionItems,
  weekLabel,
} from "./sessions";

const NOW = new Date(2026, 10, 27, 12).getTime(); // Fri 27 Nov 2026
const meta = (id: string, at: number) => ({ id, createdAt: at, updatedAt: at, deletedAt: null });

function workout(id: string, at: number, over: Partial<Workout> = {}): Workout {
  return {
    ...meta(id, at),
    status: "completed",
    kind: "strength",
    name: "Full body A",
    startedAt: at,
    endedAt: at + 3_600_000,
    bodyMassKg: 80,
    warmupDone: false,
    exercises: [
      {
        id: "e1",
        exerciseId: "bench_press",
        target: { sets: 2, repMin: 5, repMax: 8, restS: 120 },
        sets: [
          { id: "s1", kind: "working", massKg: 100, reps: 5, completedAt: at + 60_000 },
          { id: "s2", kind: "working", massKg: 100, reps: 5, completedAt: null },
          { id: "s0", kind: "warmup", massKg: 50, reps: 5, completedAt: at },
        ],
      },
    ],
    ...over,
  };
}

const cardio = (id: string, at: number, over: Partial<CardioSession> = {}): CardioSession => ({
  ...meta(id, at),
  type: "cycle",
  protocol: "zone2",
  startedAt: at,
  durationS: 2400,
  source: "manual",
  ...over,
});

const mobility = (id: string, at: number): MobilitySession => ({
  ...meta(id, at),
  kind: "mobility",
  startedAt: at,
  durationS: 600,
  routineName: null,
  drillIds: [],
});

const data = {
  workouts: [
    workout("w1", addDays(NOW, -1)),
    workout("w2", addDays(NOW, -9)),
    workout("active", NOW, { status: "active" }),
    workout("gone", NOW, { deletedAt: NOW }),
  ],
  cardioSessions: [cardio("c1", addDays(NOW, -2))],
  mobilitySessions: [mobility("m1", addDays(NOW, -20))],
  customExercises: [],
};

describe("sessionItems", () => {
  it("lists completed, live sessions newest first with their metrics", () => {
    const items = sessionItems(data);
    expect(items.map((i) => i.id)).toEqual(["w1", "c1", "w2", "m1"]);
    const w = items[0]!;
    expect(w.kind).toBe("strength");
    if (w.kind === "strength") {
      expect(w.volumeKg).toBe(500);
      expect(w.sets).toBe(1);
      expect(w.durationS).toBe(3600);
    }
    expect(items[3]!.title).toBe("Mobility");
  });

  it("filters by kind and finds by id", () => {
    expect(filterSessions(sessionItems(data), "cardio").map((i) => i.id)).toEqual(["c1"]);
    expect(findSession(data, "m1")?.kind).toBe("mobility");
    expect(findSession(data, "gone")).toBeNull();
  });
});

describe("weeks", () => {
  it("labels the current and previous week, then date ranges", () => {
    const ws = startOfIsoWeek(NOW);
    expect(weekLabel(ws, NOW)).toBe("This week");
    expect(weekLabel(startOfIsoWeek(addDays(ws, -7)), NOW)).toBe("Last week");
    expect(weekLabel(startOfIsoWeek(addDays(ws, -14)), NOW)).toBe("9–15 Nov");
    expect(weekLabel(startOfIsoWeek(new Date(2026, 10, 1).getTime()), NOW)).toBe("26 Oct – 1 Nov");
  });

  it("groups newest week first", () => {
    const groups = groupByWeek(sessionItems(data), NOW);
    expect(groups.map((g) => g.label)[0]).toBe("This week");
    expect(groups.flatMap((g) => g.items).length).toBe(4);
    for (let i = 1; i < groups.length; i++)
      expect(groups[i - 1]!.weekStart).toBeGreaterThan(groups[i]!.weekStart);
  });
});

describe("cardioTitle", () => {
  it("names the protocol and the activity", () => {
    expect(cardioTitle(cardio("x", NOW))).toBe("Zone 2 ride");
    expect(cardioTitle(cardio("x", NOW, { protocol: "free", type: "run" }))).toBe("Run");
  });
});
