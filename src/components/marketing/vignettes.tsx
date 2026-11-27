import type { ReactNode } from "react";
import { ScoreRing } from "@/components/charts/score-ring";
import { Badge } from "@/components/ui/badge";
import { ProgressBar } from "@/components/ui/progress-bar";
import { cn } from "@/lib/cn";
import {
  EXAMPLE_COMPOSITE,
  EXAMPLE_PILLARS,
  EXAMPLE_SCORES,
  PILLAR_DOT,
  PILLAR_LABEL,
  PILLAR_ORDER,
  tierFor,
} from "./example";
import { ProteinDemo } from "./protein-demo";
import { Container, Section, SectionIntro } from "./section";
import { SetLoggerDemo } from "./set-logger-demo";

function TodayVignette() {
  const weakest = PILLAR_ORDER.reduce((a, b) => (EXAMPLE_SCORES[b] < EXAMPLE_SCORES[a] ? b : a));
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-5">
        <ScoreRing
          score={EXAMPLE_COMPOSITE}
          tier={tierFor(EXAMPLE_COMPOSITE)}
          pillars={EXAMPLE_PILLARS}
          size={132}
          showLabel={false}
          label="Example Credo Score"
        />
        <div className="min-w-0 flex-1">
          <p className="label-caps text-text-3">Credo Score</p>
          <p className="mt-1 text-15 text-text">
            {tierFor(EXAMPLE_COMPOSITE)}{" "}
            <span className="font-mono text-13 text-success-ink">+3</span>
            <span className="text-13 text-text-2"> this week</span>
          </p>
        </div>
      </div>

      <ul className="mt-5 grid grid-cols-2 gap-2">
        {PILLAR_ORDER.map((p) => (
          <li key={p} className="rounded-control border border-border px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-13 text-text-2">
              <span className={cn("size-1.5 rounded-full", PILLAR_DOT[p])} />
              {PILLAR_LABEL[p]}
            </div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="font-mono text-22 text-text">{EXAMPLE_SCORES[p]}</span>
              {p === weakest ? <Badge tone="warning">Weakest</Badge> : null}
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-5 space-y-4 border-t border-border pt-5">
        <ProgressBar
          label="Zone 2 this week"
          value={118}
          max={150}
          tone="cardio"
          size="sm"
          valueLabel={<span className="font-mono">118 / 150 min</span>}
        />
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="label-caps text-text-3">Today</p>
            <p className="mt-1 truncate text-15 text-text">Lower body A · 6 exercises</p>
          </div>
          <span className="shrink-0 font-mono text-13 text-text-2">~50 min</span>
        </div>
      </div>
    </div>
  );
}

function Vignette({
  title,
  body,
  tag,
  children,
}: {
  title: string;
  body: string;
  tag: string;
  children: ReactNode;
}) {
  return (
    <figure className="mk-reveal flex flex-col lg:row-span-2 lg:grid lg:grid-rows-subgrid lg:gap-0">
      <div className="relative flex-1 rounded-sheet border border-border bg-surface p-5 shadow-float sm:p-6">
        <span className="absolute -top-2.5 left-5 rounded-full border border-border bg-bg px-2 py-0.5 text-11 font-semibold tracking-[0.08em] text-text-3 uppercase">
          {tag}
        </span>
        {children}
      </div>
      <figcaption className="mt-5 px-1">
        <p className="text-17 font-semibold text-text">{title}</p>
        <p className="mt-1 text-15 text-text-2 text-pretty">{body}</p>
      </figcaption>
    </figure>
  );
}

export function Vignettes() {
  return (
    <Section id="product" tone="muted" labelledBy="product-title">
      <Container>
        <SectionIntro
          id="product-title"
          eyebrow="The app"
          title="Built to be used between sets."
          lead="Large controls, your last session inline, and nothing to configure mid-workout. These are the real components from the app; the two on the right work."
        />
        <div className="mt-14 grid gap-10 md:mt-20 lg:grid-cols-3 lg:grid-rows-[1fr_auto] lg:gap-x-6 lg:gap-y-0">
          <Vignette
            tag="Example"
            title="Today, at a glance"
            body="Your score, the pillar that needs you most, this week's Zone 2 and the session that's next. One tap to start."
          >
            <TodayVignette />
          </Vignette>
          <Vignette
            tag="Try it"
            title="Logging that keeps up"
            body="Big steppers, the weight Credo recommends and why, and a rest timer that starts when you finish the set."
          >
            <SetLoggerDemo />
          </Vignette>
          <Vignette
            tag="Try it"
            title="Protein, and nothing else"
            body="Nutrition is one number. Tap what you ate, watch the ring close. No food diary, no calories, no macros."
          >
            <ProteinDemo />
          </Vignette>
        </div>
      </Container>
    </Section>
  );
}
