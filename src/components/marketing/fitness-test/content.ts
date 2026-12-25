import { CREDO_TEN } from "@/domain/catalog/benchmarks";
import { benchmarkNormInfo } from "@/domain/scoring/benchmark-norms";
import { findNorm, valueAtPercentile, type NormId } from "@/domain/scoring/norms";
import type { BenchmarkId } from "@/domain/types";

/** What each test shows, in one line. */
export const SHOWS: Partial<Record<BenchmarkId, string>> = {
  push_ups: "Upper-body pushing strength and endurance, with the trunk held straight.",
  dead_hang: "Grip endurance, and how well your shoulders cope with hanging.",
  plank: "How long your trunk can hold a straight line.",
  pull_ups: "Upper-body pulling strength against your own bodyweight.",
  hex_bar_deadlift: "Whole-body strength for picking something heavy off the floor.",
  back_squat: "Leg and hip strength through a full bend.",
  bench_press: "Upper-body pushing strength under load.",
  farmer_carry: "Grip, trunk and walking strength, all at once.",
  row_1000m: "One hard, sustained effort of a few minutes.",
  norwegian_4x4: "The power you can repeat over four hard intervals.",
};

/** Names of the Ten compared with estimated norms, straight from the norm metadata. */
export const ESTIMATED = CREDO_TEN.filter((b) => benchmarkNormInfo(b.id).estimate).map((b) => b.name);
export const STANDARDS = CREDO_TEN.filter((b) => benchmarkNormInfo(b.id).table === "standards").map((b) => b.name);

export function listOf(names: readonly string[]): string {
  return new Intl.ListFormat("en", { type: "conjunction" }).format(names);
}

/** The middle of the table for one age, so answers never drift from what the test uses. */
const median = (id: NormId, sex: "male" | "female", age: number) => valueAtPercentile(findNorm(id, sex, age), 50);

/** Shown on the page and in its FAQ structured data. */
export const FAQS: ReadonlyArray<{ question: string; answer: string }> = [
  {
    question: "How many push-ups should I be able to do at 40?",
    answer: `On the estimated norms used here, the middle result for ages 40 to 49 is ${median("push_ups", "male", 40)} full push-ups for men and ${median("push_ups", "female", 40)} for women. For ages 60 and over it is ${median("push_ups", "male", 60)} and ${median("push_ups", "female", 60)}.`,
  },
  {
    question: "How long should I be able to dead hang?",
    answer: `On the estimated norms used here, the middle result for ages 40 to 49 is ${median("dead_hang", "male", 40)} seconds for men and ${median("dead_hang", "female", 40)} seconds for women.`,
  },
  {
    question: "Do I need a gym?",
    answer:
      "No. Push-ups and the plank need only a floor, and the dead hang and pull-ups need a bar. The other six tests use gym equipment and are optional.",
  },
  {
    question: "How often should I retest?",
    answer: "Every 8 to 12 weeks. Test the same way each time so the results compare.",
  },
  {
    question: "Does it predict how long I will live?",
    answer:
      "No. It compares your results with other people your age and sex. It is not a medical test and says nothing about your health or lifespan.",
  },
  {
    question: "What happens to my numbers?",
    answer:
      "This page works them out in your browser and never sends them to Credo. A link you share holds only your percentiles, not your age, weight or results.",
  },
];
