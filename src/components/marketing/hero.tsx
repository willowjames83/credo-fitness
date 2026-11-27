import { ArrowRight } from "lucide-react";
import type { CSSProperties } from "react";
import { ScoreRing } from "@/components/charts/score-ring";
import { layoutArcs, polar } from "@/components/charts/geometry";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { Container } from "./section";
import {
  EXAMPLE_COMPOSITE,
  EXAMPLE_PILLARS,
  EXAMPLE_SCORES,
  PILLAR_DOT,
  PILLAR_LABEL,
  PILLAR_ORDER,
  PILLAR_WEIGHTS,
  tierFor,
} from "./example";

const RING = 280;
const LABEL_RADIUS = RING / 2 + 34;

/** Arc midpoints, using the same layout maths as ScoreRing, so labels sit beside their arcs. */
function arcMidpoints() {
  const stroke = Math.max(5, RING * 0.052);
  const r = RING / 2 - stroke / 2 - 1;
  const gapDeg = ((Math.max(3, RING * 0.022) + stroke) / r) * (180 / Math.PI);
  const spans = layoutArcs(
    PILLAR_ORDER.map((p) => PILLAR_WEIGHTS[p]),
    gapDeg,
  );
  return PILLAR_ORDER.map((pillar, i) => {
    const [a, b] = spans[i]!;
    const mid = (a + b) / 2;
    const [x, y] = polar(0, 0, LABEL_RADIUS, mid);
    const side = Math.abs(x) < 40 ? "center" : x > 0 ? "right" : "left";
    return { pillar, x, y, side } as const;
  });
}

function delay(ms: number): CSSProperties {
  return { "--d": `${ms}ms` } as CSSProperties;
}

export function Hero() {
  const labels = arcMidpoints();
  const tier = tierFor(EXAMPLE_COMPOSITE);

  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden">
      <Container className="grid items-center gap-16 pt-14 pb-20 md:pt-24 md:pb-32 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-12">
        <div>
          <p className="mk-enter label-caps text-text-3" style={delay(0)}>
            Longevity training · four pillars · one score
          </p>
          <h1
            id="hero-title"
            className="mk-enter mt-5 font-display display-tight text-[44px] leading-[1.02] text-text text-balance sm:text-72 sm:leading-[1.0]"
            style={delay(60)}
          >
            Train for the body you want today, and need <em className="italic">at&nbsp;80.</em>
          </h1>
          <p
            className="mk-enter mt-7 max-w-[34rem] text-17 text-text-2 text-pretty"
            style={delay(140)}
          >
            Strength, cardio, stability and protein, programmed and scored in one place. Credo plans
            your training, sets your weights, guides your cardio and keeps one honest number for how
            you are doing.
          </p>
          <div className="mk-enter mt-9 flex flex-wrap items-center gap-3" style={delay(200)}>
            <Button href="/app" variant="ember" size="lg" trailingIcon={<ArrowRight />}>
              Start free
            </Button>
            <Button href="/#how-it-works" variant="ghost" size="lg">
              How it works
            </Button>
          </div>
          <ul
            className="mk-enter mt-8 flex flex-wrap gap-x-6 gap-y-2 text-13 text-text-3"
            style={delay(260)}
            aria-label="At a glance"
          >
            {["Free plan, no card", "Installs from your browser", "Works offline in the gym"].map(
              (t) => (
                <li key={t} className="flex items-center gap-2">
                  <span aria-hidden className="size-1 rounded-full bg-text-3" />
                  {t}
                </li>
              ),
            )}
          </ul>
        </div>

        <figure className="mk-enter relative mx-auto flex flex-col items-center" style={delay(120)}>
          {/* Quiet concentric guides behind the ring. */}
          <div
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-[54%]"
          >
            <div className="size-[400px] rounded-full border border-border/70" />
            <div className="absolute inset-[56px] rounded-full border border-border/50" />
          </div>

          <div className="relative" style={{ width: RING, height: RING }}>
            <ScoreRing
              score={EXAMPLE_COMPOSITE}
              tier={tier}
              pillars={EXAMPLE_PILLARS}
              size={RING}
              label="Example Credo Score"
              className="max-sm:scale-[0.86]"
            />
            {/* Direct labels beside each arc (from 640 px; a legend below replaces them on phones). */}
            <ul aria-hidden className="hidden sm:block">
              {labels.map(({ pillar, x, y, side }, i) => (
                <li
                  key={pillar}
                  className={cn(
                    "mk-enter absolute flex flex-col whitespace-nowrap",
                    side === "right"
                      ? "items-start"
                      : side === "left"
                        ? "items-end"
                        : "items-center",
                  )}
                  style={{
                    ...delay(520 + i * 60),
                    left: RING / 2 + x,
                    top: RING / 2 + y,
                    transform: `translate(${side === "right" ? "0" : side === "left" ? "-100%" : "-50%"}, -50%)`,
                  }}
                >
                  <span className="label-caps text-text-3">{PILLAR_LABEL[pillar]}</span>
                  <span className="font-mono text-17 text-text">{EXAMPLE_SCORES[pillar]}</span>
                </li>
              ))}
            </ul>
          </div>

          <ul
            aria-hidden
            className="mt-6 grid w-full max-w-[300px] grid-cols-2 gap-x-6 gap-y-2.5 sm:hidden"
          >
            {PILLAR_ORDER.map((pillar) => (
              <li key={pillar} className="flex items-center gap-2 text-15 text-text-2">
                <span className={cn("size-2 rounded-full", PILLAR_DOT[pillar])} />
                {PILLAR_LABEL[pillar]}
                <span className="ml-auto font-mono text-text">{EXAMPLE_SCORES[pillar]}</span>
              </li>
            ))}
          </ul>

          <figcaption className="mt-8 text-center text-13 text-text-3 text-balance sm:mt-20">
            An example Credo Score. Yours is built only from what you log.
          </figcaption>
        </figure>
      </Container>
    </section>
  );
}
