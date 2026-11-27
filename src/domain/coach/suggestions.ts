/**
 * Suggested opening questions for the coach, drawn from the athlete's own situation. Pure.
 */
import type { Pillar } from "../types";
import type { CoachContext } from "./context";

export interface CoachSuggestion {
  /** Stable key for React lists and tests. */
  key: string;
  /** What the chip shows. */
  label: string;
  /** What gets sent. */
  prompt: string;
}

const PILLAR_NAME: Record<Pillar, string> = {
  strength: "strength",
  cardio: "cardio",
  stability: "stability",
  nutrition: "protein",
};

/** Up to `max` suggestions, most specific first. Always returns at least two. */
export function coachSuggestions(ctx: CoachContext | null, max = 4): CoachSuggestion[] {
  const out: CoachSuggestion[] = [];
  if (ctx) {
    const next = ctx.program?.nextDay;
    if (next) {
      out.push({
        key: "today",
        label: `Prep for ${next.label}`,
        prompt: `What should I focus on in my next session, ${next.label}? Any cues or loads to watch?`,
      });
    }
    const plateau = ctx.insights.find((i) => i.kind === "plateau");
    if (plateau) {
      out.push({ key: "plateau", label: plateau.title, prompt: `${plateau.title}. ${plateau.detail} How do I break through it?` });
    }
    const deload = ctx.insights.find((i) => i.kind === "deload");
    if (deload && !plateau) {
      out.push({ key: "deload", label: "Do I need a deload?", prompt: `${deload.title}. Should I deload now, and how?` });
    }
    const weakest = ctx.scores.weakest;
    if (weakest) {
      const p = ctx.scores.pillars.find((x) => x.pillar === weakest);
      out.push({
        key: "weakest",
        label: `Raise my ${PILLAR_NAME[weakest]} score`,
        prompt: `My ${PILLAR_NAME[weakest]} score${p?.score != null ? ` is ${p.score}` : " is my weakest"}. What is the single most effective thing I can change this week?`,
      });
    }
    if (ctx.cardio.zone2ThisWeekMin < ctx.cardio.zone2TargetMin && ctx.cardio.zone2TargetMin > 0) {
      out.push({
        key: "zone2",
        label: "Fit in my Zone 2",
        prompt: `I'm at ${ctx.cardio.zone2ThisWeekMin} of ${ctx.cardio.zone2TargetMin} Zone 2 minutes this week. How should I fit the rest around my lifting?`,
      });
    }
    if (ctx.protein.targetG > 0 && ctx.protein.todayG < ctx.protein.targetG) {
      out.push({
        key: "protein",
        label: "Hit my protein today",
        prompt: `I've had ${ctx.protein.todayG} g of my ${ctx.protein.targetG} g protein today. Easy ways to close the gap?`,
      });
    }
  }
  out.push({ key: "week", label: "Review my week", prompt: "Review my last week of training. What went well and what should I change?" });
  out.push({ key: "plan", label: "Build me a plan", prompt: "Build me a training plan that fits my schedule and equipment." });
  const seen = new Set<string>();
  return out.filter((s) => (seen.has(s.key) ? false : (seen.add(s.key), true))).slice(0, Math.max(2, max));
}
