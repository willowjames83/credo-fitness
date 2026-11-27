import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Pillar } from "@/domain/types";
import { PillarGlyph } from "./pillar-glyph";
import { Container, Section, SectionIntro } from "./section";

/*
 * Written to stay inside what the research broadly supports. No statistics, no quotes, no
 * endorsements: the claims are about associations and widely used practice, not promises.
 */
const PRINCIPLES: { pillar: Pillar; title: string; body: string; inCredo: string }[] = [
  {
    pillar: "strength",
    title: "Strength and grip are markers of healthy ageing.",
    body: "In large observational studies, people with more muscle strength, and grip strength in particular, tend to age with fewer limitations. Muscle and strength decline with age when they are not trained, and both respond to training at any age.",
    inCredo:
      "Progressive strength plans for every major movement pattern, with grip, carries and dead hangs counted in your Strength Score.",
  },
  {
    pillar: "cardio",
    title: "Aerobic fitness is one of the strongest signals we have.",
    body: "Cardiorespiratory fitness, usually expressed as VO₂ max, is consistently linked with long-term health in the research literature. A broad base of easy aerobic work plus a small amount of hard interval training is a widely used way to build it.",
    inCredo:
      "Weekly Zone 2 minutes against a target, guided Norwegian 4×4 intervals, and VO₂ max tracked against age norms.",
  },
  {
    pillar: "stability",
    title: "Balance and mobility keep you capable.",
    body: "Balance, mobility and core control matter more with every decade: they help you move well, stay independent and lower the risk of falls. They also keep the rest of your training going by making it easier to train without niggles.",
    inCredo:
      "Warm-ups generated from each session, McGill Big 3, mobility and balance routines, and balance and grip tests.",
  },
  {
    pillar: "nutrition",
    title: "Protein is the nutrition lever that matters most here.",
    body: "Building and keeping muscle depends on eating enough protein, and needs tend to rise with training and with age. For most people, hitting a consistent daily target does more than any amount of detailed food tracking.",
    inCredo:
      "A daily target from your bodyweight and goal: 2.2 g per kg for muscle and strength goals, 1.8 g per kg otherwise, or set your own.",
  },
];

export function Principles() {
  return (
    <Section id="science" tone="muted" labelledBy="science-title">
      <Container>
        <SectionIntro
          id="science-title"
          eyebrow="The principles"
          title="What the research points to, and how Credo uses it."
          lead="Credo is built on ideas that are well established in exercise science. It doesn't promise you a longer life; it makes the training that's associated with one easier to do consistently."
        />
        <ol className="mt-14 grid gap-x-12 gap-y-12 md:mt-20 md:grid-cols-2">
          {PRINCIPLES.map(({ pillar, title, body, inCredo }) => (
            <li key={pillar} className="mk-reveal border-t border-border pt-7">
              <PillarGlyph pillar={pillar} size={22} />
              <h3 className="mt-5 font-display display-tight text-30 text-text text-balance">
                {title}
              </h3>
              <p className="mt-4 text-15 text-text-2 text-pretty">{body}</p>
              <p className="mt-4 text-15 text-text text-pretty">
                <span className="label-caps mr-2 text-text-3">In Credo</span>
                {inCredo}
              </p>
            </li>
          ))}
        </ol>
        <div className="mk-reveal mt-14 flex flex-col gap-4 border-t border-border pt-7 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl text-13 text-text-3">
            General information, not medical advice. If you have a health condition, are pregnant or
            are returning after injury, check with a clinician before starting a new programme.
          </p>
          <Link
            href="/blog"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-15 font-semibold text-text underline-offset-4 hover:underline"
          >
            Read the articles <ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
      </Container>
    </Section>
  );
}
