import { describe, expect, it } from "vitest";
import { nextSession, weekSessionsPlan, type Program, type UserData } from "@/domain";
import { at, emptyData, preferences, profile } from "@/domain/testing/fixtures";
import { exerciseHref, plannedDay, plannedSession, plannedWorkoutHref, upcomingSessions } from "./session-plan";
import { safeNext } from "./safe-next";

const NOW = at(2026, 3, 8, 9); // Sunday morning: one day left in the week
const day = (id: string, ...ids: string[]) => ({
  id: `p:${id}`,
  label: `Day ${id}`,
  focus: [],
  exercises: ids.map((exerciseId) => ({ exerciseId, sets: 3, repMin: 6, repMax: 8, restS: 120 })),
});
const program: Program = {
  id: "p",
  createdAt: 0,
  updatedAt: 0,
  name: "P",
  summary: "P",
  source: "custom",
  goal: "build_muscle",
  difficulty: "intermediate",
  daysPerWeek: 3,
  progression: "double",
  blockWeeks: 6,
  // Every day opens with the same lift, as full-body plans often do.
  days: [day("a", "back_squat", "bench_press"), day("b", "back_squat", "barbell_row"), day("c", "back_squat")],
};
const data = emptyData({
  profile: profile(),
  preferences: preferences({ variety: "low" }),
  programs: [program],
  programState: { id: "me", createdAt: 0, updatedAt: 0, activeProgramId: "p", startedAt: 0, week: 1, nextDayIndex: 0 },
}) as UserData;
const next = nextSession(data, NOW)!;
const sessions = upcomingSessions(data, next, weekSessionsPlan(data, NOW), NOW);

describe("upcomingSessions", () => {
  it("runs on into next week when this one has no days left", () => {
    expect(sessions.map((s) => [s.label, s.status, s.thisWeek])).toEqual([
      ["Day a", "next", true],
      ["Day b", "later", false],
      ["Day c", "later", false],
    ]);
  });

  it("is what Start builds: the first is the next session, each the day it names", () => {
    expect(sessions[0]).toMatchObject(plannedSession(data, next, NOW));
    for (const s of sessions) {
      expect(s.workout.programDayId).toBe(s.day.id);
      expect(s.workout.exercises).toEqual(plannedDay(data, next, s.day, NOW).workout.exercises);
      expect(s.minutes).toBeGreaterThan(0);
    }
  });

  it("gives sessions different photos while they have one to spare", () => {
    expect(sessions.map((s) => s.lead?.exerciseId)).toEqual(["back_squat", "barbell_row", "back_squat"]);
  });
});

describe("links", () => {
  it("carry the way back through a workout to an exercise and out again", () => {
    const workout = plannedWorkoutHref("p:b", "/app");
    const q = (href: string, key: string) => new URL(href, "http://x").searchParams.get(key);
    expect(q(workout, "day")).toBe("p:b");
    const back = safeNext(q(exerciseHref("bench_press", workout), "from"));
    expect(q(back, "day")).toBe("p:b");
    expect(safeNext(q(back, "from"))).toBe("/app");
  });
});
