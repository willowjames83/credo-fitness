import type { Pillar } from "@/domain";
import type { Tone } from "@/components/ui/tone";

/** Display order everywhere outside the ring (the ring has its own clockwise order). */
export const PILLAR_ORDER: readonly Pillar[] = ["strength", "cardio", "stability", "nutrition"];

export const PILLAR_META: Record<
  Pillar,
  { name: string; tone: Tone; dot: string; ink: string; blurb: string }
> = {
  strength: {
    name: "Strength",
    tone: "strength",
    dot: "bg-strength",
    ink: "text-strength-ink",
    blurb: "Your best lifts, holds and carries against people your age.",
  },
  cardio: {
    name: "Cardio",
    tone: "cardio",
    dot: "bg-cardio",
    ink: "text-cardio-ink",
    blurb: "Zone 2 minutes, frequency, consistency and VO₂ max.",
  },
  stability: {
    name: "Stability",
    tone: "stability",
    dot: "bg-stability",
    ink: "text-stability-ink",
    blurb: "Warm-ups, core work, single-leg work and mobility practice.",
  },
  nutrition: {
    name: "Nutrition",
    tone: "nutrition",
    dot: "bg-nutrition",
    ink: "text-nutrition-ink",
    blurb: "Protein against your daily target, and how often you log it.",
  },
};

export function isPillar(x: string): x is Pillar {
  return (PILLAR_ORDER as readonly string[]).includes(x);
}
