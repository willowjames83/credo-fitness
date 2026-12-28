/**
 * The Credo domain engine: pure, tested TypeScript. Import from "@/domain".
 * See src/domain/README.md for the API reference.
 */
export * from "./types";
export * from "./units";
export * from "./records";

// Catalogue
export * from "./catalog/exercises";
export * from "./catalog/benchmarks";
export * from "./catalog/programs";
export * from "./catalog/mobility";
export * from "./catalog/protein-sources";

// Training engine
export * from "./engine/e1rm";
export * from "./engine/prs";
export * from "./engine/measure";
export * from "./engine/weights";
export * from "./engine/recovery";
export * from "./engine/rotation";
export * from "./engine/generator";
export * from "./engine/session";
export * from "./engine/today";
export * from "./engine/insights";
export * from "./engine/roles";
export * from "./engine/metcon";
export * from "./engine/time";
export * from "./engine/volume";
export * from "./engine/block";
export * from "./engine/progression";
export * from "./engine/calibration";
export * from "./engine/supersets";
export * from "./engine/format";
export * from "./engine/describe";
export * from "./engine/plan-preferences";
export * from "./engine/plan-analysis";
export * from "./engine/outcome";
export * from "./engine/next-time";
export * from "./engine/past";

// Cardio
export * from "./cardio/zones";
export * from "./cardio/vo2max";
export * from "./cardio/protocols";

// Stability
export * from "./stability/warmup";
export * from "./stability/player";

// Nutrition (protein)
export * from "./nutrition/targets";

// Scoring
export * from "./scoring/standards";
export * from "./scoring/norms";
export * from "./scoring/tiers";
export * from "./scoring/strength";
export * from "./scoring/cardio";
export * from "./scoring/stability";
export * from "./scoring/nutrition";
export * from "./scoring/personal";
export * from "./scoring/daily";
export * from "./scoring/goals";
export * from "./scoring/credo";

// Selectors
export * from "./selectors/current";
export * from "./selectors/exercises";
export * from "./selectors/activity";
export * from "./selectors/history";
export * from "./selectors/volume";
export * from "./selectors/week";
export * from "./selectors/week-summary";
export * from "./selectors/lifts";
export * from "./selectors/momentum";
