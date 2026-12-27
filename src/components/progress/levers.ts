/**
 * "What would move this score most": one concrete, linked action per pillar, derived from the
 * pillar's components (and, for strength, the eight subscores). Pure.
 */
import type { BenchmarkId, Pillar, PillarScore } from "@/domain";
import type { StrengthSubscore, StrengthSubscoreKey } from "@/domain/scoring/strength";

export interface Lever {
  /** One sentence, imperative. */
  action: string;
  /** Why this one: what it moves. */
  why: string;
  href: string;
  cta: string;
}

export const PILLAR_NAME: Record<Pillar, string> = {
  strength: "Strength",
  cardio: "Cardio",
  stability: "Stability",
  nutrition: "Nutrition",
};

const log = (id: BenchmarkId) => `/app/progress/credo-ten?log=${id}`;

/** What to do to earn a first score for a pillar. */
export function earnLever(pillar: Pillar): Lever {
  switch (pillar) {
    case "strength":
      return {
        action: "Finish a workout or test two lifts.",
        why: "Strength scores from your best lifts against people your age.",
        href: "/app/train/session?start=next",
        cta: "Start a workout",
      };
    case "cardio":
      return {
        action: "Log a cardio session.",
        why: "Any walk, ride, run or row starts your Zone 2 minutes.",
        href: "/app/train/cardio",
        cta: "Log cardio",
      };
    case "stability":
      return {
        action: "Log a workout or a mobility session.",
        why: "Warm-ups, core work and balance practice all count.",
        href: "/app/train/stability",
        cta: "Open stability",
      };
    case "nutrition":
      return {
        action: "Log today's protein.",
        why: "Nutrition is one number: protein against your daily target.",
        href: "/app/protein",
        cta: "Log protein",
      };
  }
}

const COMPONENT_LEVER: Record<string, Lever> = {
  zone2: {
    action: "Add a 30–45 minute Zone 2 session.",
    why: "Zone 2 minutes are 40% of your cardio score.",
    href: "/app/train/cardio",
    cta: "Log cardio",
  },
  frequency: {
    action: "Fit in one more cardio session this week.",
    why: "Three sessions a week scores full marks for frequency.",
    href: "/app/train/cardio",
    cta: "Log cardio",
  },
  consistency: {
    action: "Do some cardio every week.",
    why: "Each of the last four weeks with cardio counts.",
    href: "/app/train/cardio",
    cta: "Log cardio",
  },
  vo2max: {
    action: "Retest your VO₂ max.",
    why: "VO₂ max is the strongest single predictor of lifespan in the score.",
    href: log("vo2max"),
    cta: "Log VO₂ max",
  },
  warmup: {
    action: "Warm up before your next session.",
    why: "Warm-up adherence is 30% of stability.",
    href: "/app/train/stability?warmup=next",
    cta: "Today's warm-up",
  },
  core: {
    action: "Add core work: a plank or the McGill Big 3.",
    why: "Six core sets a week scores full marks.",
    href: "/app/train/stability",
    cta: "Open stability",
  },
  unilateral: {
    action: "Add single-leg work, like split squats or step-ups.",
    why: "Four single-leg or balance sets a week scores full marks.",
    href: "/app/train/stability",
    cta: "Open stability",
  },
  mobility: {
    action: "Do a 10-minute mobility routine.",
    why: "Three mobility or balance sessions a week scores full marks.",
    href: "/app/train/stability",
    cta: "Open stability",
  },
  protein: {
    action: "Hit your protein target today.",
    why: "Days within 10% of target score full marks.",
    href: "/app/protein",
    cta: "Log protein",
  },
  logging: {
    action: "Log protein every day, even rough numbers.",
    why: "Logging consistency is 40% of nutrition.",
    href: "/app/protein",
    cta: "Log protein",
  },
};

const SUBSCORE_TEST: Record<StrengthSubscoreKey, { benchmark: BenchmarkId; name: string }> = {
  upper_push: { benchmark: "bench_press", name: "bench press" },
  upper_pull: { benchmark: "pull_ups", name: "pull-ups" },
  lower_push: { benchmark: "back_squat", name: "back squat" },
  lower_pull: { benchmark: "hex_bar_deadlift", name: "deadlift" },
  core: { benchmark: "plank", name: "plank hold" },
  grip: { benchmark: "dead_hang", name: "dead hang" },
  carry: { benchmark: "farmer_carry", name: "farmer carry" },
  endurance: { benchmark: "push_ups", name: "push-ups" },
};

/** The component whose shortfall costs the most score: max(weight × (100 − score)). */
export function biggestGap<T extends { score: number; weight: number }>(
  components: readonly T[],
): T | null {
  let best: T | null = null;
  let gap = 0;
  for (const c of components) {
    const g = c.weight * (100 - c.score);
    if (g > gap) {
      gap = g;
      best = c;
    }
  }
  return best;
}

/**
 * Strength: test an unmeasured movement first (it completes the picture), else train the one with
 * the most to add to the score, which is not always the lowest (the big lifts weigh more).
 */
export function strengthLever(subscores: readonly StrengthSubscore[]): Lever | null {
  const missing = subscores.filter((s) => s.score == null).sort((a, b) => b.weight - a.weight)[0];
  if (missing) {
    const t = SUBSCORE_TEST[missing.key];
    return {
      action: `Test your ${t.name}.`,
      why: `${missing.label} has no result in the last 90 days, so it is left out of your score.`,
      href: log(t.benchmark),
      cta: "Log a result",
    };
  }
  const target = biggestGap(subscores.map((s) => ({ ...s, score: s.score ?? 0 })));
  if (!target) return null;
  const t = SUBSCORE_TEST[target.key];
  return {
    action: `Bring up your ${target.label.toLowerCase()}.`,
    why: `At the ${ordinal(target.score)} percentile it has the most to add. Retest your ${t.name} as it improves.`,
    href: log(t.benchmark),
    cta: "Log a result",
  };
}

/** The single action that would move a pillar the most. */
export function pillarLever(
  pillar: Pillar,
  score: PillarScore,
  strength?: readonly StrengthSubscore[],
): Lever {
  if (score.score == null) {
    if (pillar === "strength" && strength) return strengthLever(strength) ?? earnLever(pillar);
    return earnLever(pillar);
  }
  if (pillar === "strength" && strength) return strengthLever(strength) ?? earnLever(pillar);
  if (pillar === "cardio" && !score.components.some((c) => c.key === "vo2max")) {
    const gap = biggestGap(score.components);
    // Without a VO₂ max the score is incomplete; suggest it once the habits are in place.
    if (!gap || gap.weight * (100 - gap.score) < 8) {
      return {
        action: "Log a VO₂ max value.",
        why: "It completes your cardio score (20%).",
        href: log("vo2max"),
        cta: "Log VO₂ max",
      };
    }
  }
  const gap = biggestGap(score.components);
  if (gap && COMPONENT_LEVER[gap.key]) return COMPONENT_LEVER[gap.key]!;
  return {
    action: "Keep doing what you're doing.",
    why: "Every part of this score is at or near full marks.",
    href: "/app/progress",
    cta: "See progress",
  };
}

export function ordinal(n: number): string {
  const r = Math.round(n);
  const s = r % 100 >= 11 && r % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][r % 10] ?? "th");
  return `${r}${s}`;
}
