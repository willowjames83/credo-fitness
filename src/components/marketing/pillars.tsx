import { Check } from "lucide-react";
import type { Pillar } from "@/domain/types";
import { PILLAR_LABEL, PILLAR_WEIGHTS } from "./example";
import { PillarGlyph } from "./pillar-glyph";
import { Container, Section, SectionIntro } from "./section";

const PILLARS: { pillar: Pillar; title: string; body: string; features: string[] }[] = [
  {
    pillar: "strength",
    title: "Plans that set every weight for you.",
    body: "Credo builds an adaptive strength plan around your equipment, schedule and experience, then reads every session: the load, the reps, how hard it felt. Each lift moves up, holds or eases off next time.",
    features: [
      "Adaptive plans with scheduled deloads",
      "Recommended loads from your own history",
      "Your favourite exercises win their slot",
      "Strength Score with eight subscores",
    ],
  },
  {
    pillar: "cardio",
    title: "Zone 2 minutes and VO₂ max.",
    body: "The two cardio numbers worth caring about for the long run. Log a session by hand or run it live, see your Zone 2 minutes against a weekly target, and follow guided intervals when it is time to work hard.",
    features: [
      "Guided Zone 2 and Norwegian 4×4",
      "Heart-rate zones from your age or measured max",
      "VO₂ max entry and estimate, with age norms",
      "A weekly cardio plan that fits around lifting",
    ],
  },
  {
    pillar: "stability",
    title: "The pillar everyone skips.",
    body: "Credo generates a warm-up from the session you are about to do and keeps mobility, balance and core work in the plan, so it happens without you having to remember it.",
    features: [
      "Warm-ups generated from today's session",
      "McGill Big 3, mobility and balance routines",
      "A guided player that counts you through",
      "Balance and grip tests to track over time",
    ],
  },
  {
    pillar: "nutrition",
    title: "One number: daily protein.",
    body: "No food diary, no calories, no macros. Credo sets a daily protein target from your bodyweight and goal and gives you the fastest possible way to log against it.",
    features: [
      "One-tap adds from 10 to 50 g",
      "Saved presets, like “Morning shake · 30 g”",
      "A lookup of protein in common foods",
      "A 7-day view and streak",
    ],
  },
];

export function Pillars() {
  return (
    <Section id="pillars" labelledBy="pillars-title">
      <Container>
        <SectionIntro
          id="pillars-title"
          eyebrow="The four pillars"
          title="Every part of training that matters for the long run."
          lead="Four pillars, weighted by how much they matter. Credo programs each one, tracks it and scores it, from the same log."
        />

        <ul className="mt-14 grid gap-px overflow-hidden rounded-card border border-border bg-border md:mt-20 md:grid-cols-2">
          {PILLARS.map(({ pillar, title, body, features }) => (
            <li key={pillar} className="mk-reveal flex flex-col bg-surface p-6 sm:p-8 lg:p-10">
              <div className="flex items-center gap-3">
                <PillarGlyph pillar={pillar} size={28} />
                <h3 className="text-17 font-semibold text-text">{PILLAR_LABEL[pillar]}</h3>
                <span className="ml-auto font-mono text-13 text-text-3">
                  {PILLAR_WEIGHTS[pillar]}% of score
                </span>
              </div>
              <p className="mt-8 font-display display-tight text-30 text-text text-balance">
                {title}
              </p>
              <p className="mt-4 text-15 text-text-2 text-pretty">{body}</p>
              <ul className="mt-8 space-y-2.5 border-t border-border pt-6">
                {features.map((f) => (
                  <li key={f} className="flex gap-3 text-15 text-text">
                    <Check aria-hidden className="mt-[3px] size-4 shrink-0 text-text-3" />
                    {f}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </Container>
    </Section>
  );
}
