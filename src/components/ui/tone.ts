import type { ScoreCategory } from "@/domain/types";

/** Semantic colour roles shared by badges, chips, bars and charts. */
export type Tone =
  | "neutral"
  | "ember"
  | ScoreCategory
  | "success"
  | "warning"
  | "danger";

/** Soft background + readable ink (chips, badges). */
export const toneSoft: Record<Tone, string> = {
  neutral: "bg-surface-2 text-text-2",
  ember: "bg-ember-tint text-ember-ink",
  strength: "bg-strength-tint text-strength-ink",
  stability: "bg-stability-tint text-stability-ink",
  cardio: "bg-cardio-tint text-cardio-ink",
  nutrition: "bg-nutrition-tint text-nutrition-ink",
  sleep: "bg-sleep-tint text-sleep-ink",
  mind: "bg-mind-tint text-mind-ink",
  steps: "bg-steps-tint text-steps-ink",
  alcohol: "bg-alcohol-tint text-alcohol-ink",
  success: "bg-success-tint text-success-ink",
  warning: "bg-warning-tint text-warning-ink",
  danger: "bg-danger-tint text-danger-ink",
};

/** Text colour that passes AA on bg / surface / surface-2. */
export const toneInk: Record<Tone, string> = {
  neutral: "text-text",
  ember: "text-ember-ink",
  strength: "text-strength-ink",
  stability: "text-stability-ink",
  cardio: "text-cardio-ink",
  nutrition: "text-nutrition-ink",
  sleep: "text-sleep-ink",
  mind: "text-mind-ink",
  steps: "text-steps-ink",
  alcohol: "text-alcohol-ink",
  success: "text-success-ink",
  warning: "text-warning-ink",
  danger: "text-danger-ink",
};

/** Solid fill (bars, markers). */
export const toneFill: Record<Tone, string> = {
  neutral: "bg-text",
  ember: "bg-ember",
  strength: "bg-strength",
  stability: "bg-stability",
  cardio: "bg-cardio",
  nutrition: "bg-nutrition",
  sleep: "bg-sleep",
  mind: "bg-mind",
  steps: "bg-steps",
  alcohol: "bg-alcohol",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
};

/** Border in the tone colour. */
export const toneBorder: Record<Tone, string> = {
  neutral: "border-text",
  ember: "border-ember",
  strength: "border-strength",
  stability: "border-stability",
  cardio: "border-cardio",
  nutrition: "border-nutrition",
  sleep: "border-sleep",
  mind: "border-mind",
  steps: "border-steps",
  alcohol: "border-alcohol",
  success: "border-success",
  warning: "border-warning",
  danger: "border-danger",
};

/** CSS variable for SVG `stroke` / `fill` and inline styles. */
export const toneVar: Record<Tone, string> = {
  neutral: "var(--text)",
  ember: "var(--ember)",
  strength: "var(--ember)",
  stability: "var(--stability)",
  cardio: "var(--cardio)",
  nutrition: "var(--nutrition)",
  sleep: "var(--sleep)",
  mind: "var(--mind)",
  steps: "var(--steps)",
  alcohol: "var(--alcohol)",
  success: "var(--success)",
  warning: "var(--warning)",
  danger: "var(--danger)",
};

/** CSS variable for text-safe ink (SVG text labels). */
export const toneInkVar: Record<Tone, string> = {
  neutral: "var(--text)",
  ember: "var(--ember-ink)",
  strength: "var(--ember-ink)",
  stability: "var(--stability-ink)",
  cardio: "var(--cardio-ink)",
  nutrition: "var(--nutrition-ink)",
  sleep: "var(--sleep-ink)",
  mind: "var(--mind-ink)",
  steps: "var(--steps-ink)",
  alcohol: "var(--alcohol-ink)",
  success: "var(--success-ink)",
  warning: "var(--warning-ink)",
  danger: "var(--danger-ink)",
};

/** Muted track colour for a tone (rings, progress tracks). */
export const toneTrackVar: Record<Tone, string> = {
  neutral: "var(--surface-2)",
  ember: "var(--ember-track)",
  strength: "var(--ember-track)",
  stability: "var(--stability-track)",
  cardio: "var(--cardio-track)",
  nutrition: "var(--nutrition-track)",
  sleep: "var(--sleep-track)",
  mind: "var(--mind-track)",
  steps: "var(--steps-track)",
  alcohol: "var(--alcohol-track)",
  success: "var(--success-tint)",
  warning: "var(--warning-tint)",
  danger: "var(--danger-tint)",
};
