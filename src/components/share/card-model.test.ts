import { describe, expect, it } from "vitest";
import { computeScores } from "@/domain";
import { workoutShareSnapshot } from "@/domain/coach";
import { ASOF, heavyUser } from "@/domain/coach/testing";
import { emptyData } from "@/domain/testing/fixtures";
import { cardFileName } from "./render";
import { formatCardDate, prCardModel, scoreCardModel, workoutCardModel } from "./card-model";

describe("share card models", () => {
  it("formats a PR in the user's unit with its improvement", () => {
    const m = prCardModel(
      { exerciseId: "back_squat", workoutId: "w", achievedAt: ASOF, e1rmKg: 120, previousE1rmKg: 115, set: { massKg: 102.0583, reps: 5 } },
      { exerciseName: "Back Squat", unit: "lb" },
    );
    expect(m).toMatchObject({ exercise: "Back Squat", load: "225", unit: "lb", reps: 5, e1rm: "265 lb", delta: "+11 lb" });
    expect(m.date).toBe(formatCardDate(ASOF));
    const first = prCardModel(
      { exerciseId: "x", workoutId: "w", achievedAt: ASOF, e1rmKg: 100, previousE1rmKg: null, set: { massKg: 100, reps: 1 } },
      { exerciseName: "X", unit: "kg" },
    );
    expect(first.delta).toBeNull();
    expect(first.load).toBe("100");
    expect(m.metric).toBe("Est. 1RM");
  });

  it("labels an accessory rep record as reps, not an estimated 1RM", () => {
    const m = prCardModel(
      { exerciseId: "hammer_curl", workoutId: "w", achievedAt: ASOF, e1rmKg: 20, previousE1rmKg: null, set: { massKg: 14, reps: 12 }, kind: "reps", previousReps: 10 },
      { exerciseName: "Hammer Curl", unit: "kg" },
    );
    expect(m).toMatchObject({ metric: "Rep record", e1rm: "12 reps", delta: "+2", load: "14", reps: 12 });
  });

  it("puts PRs and loaded lifts first on the workout card", () => {
    const data = heavyUser();
    const w = [...data.workouts].sort((a, b) => b.startedAt - a.startedAt)[0]!;
    const m = workoutCardModel(workoutShareSnapshot(w, data), 3);
    expect(m.stats.map((s) => s.label)).toEqual(["Volume", "Sets", "Minutes", expect.stringMatching(/^PRs?$/)]);
    expect(m.stats[0]!.unit).toBe("lb");
    expect(m.topSets).toHaveLength(3);
    expect(m.topSets[0]!.pr).toBe(true);
    expect(m.topSets.every((s) => s.set.length > 0)).toBe(true);
    expect(m.moreExercises).toBe(3);
    expect(m.duration).toBe("60 min");
  });

  it("shows an unscored Credo Score honestly", () => {
    const empty = scoreCardModel(computeScores(emptyData(), ASOF));
    expect(empty.score).toBeNull();
    expect(empty.tier).toBe("Not scored yet");
    const full = scoreCardModel(computeScores(heavyUser(), ASOF), { delta: -3 });
    expect(full.pillars.map((p) => p.label)).toEqual(["Strength", "Cardio", "Stability", "Protein"]);
    expect(full.delta).toBe("−3 this week");
  });

  it("names files sensibly", () => {
    expect(cardFileName({ kind: "score" } as never, "story")).toBe("credo-score-story.png");
    expect(cardFileName({ kind: "pr", exercise: "Back Squat!" } as never, "square")).toBe("credo-pr-back-squat.png");
  });
});
