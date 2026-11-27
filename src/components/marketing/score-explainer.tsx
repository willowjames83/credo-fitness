import { ScoreRing } from "@/components/charts/score-ring";
import { cn } from "@/lib/cn";
import { PILLAR_DOT, PILLAR_LABEL, PILLAR_ORDER, PILLAR_WEIGHTS, TIERS } from "./example";
import { Container, Section, SectionIntro } from "./section";

const EMPTY_PILLARS = {
  strength: { score: 64, weight: 35 },
  cardio: { score: null, weight: 35 },
  stability: { score: 52, weight: 15 },
  nutrition: { score: 78, weight: 15 },
};
/** Pillars with no data are left out and the rest re-normalised (PLAN §4). */
const EMPTY_COMPOSITE = Math.round((64 * 35 + 52 * 15 + 78 * 15) / 65);

export function ScoreExplainer() {
  return (
    <Section id="score" labelledBy="score-title">
      <Container className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-20">
        <div>
          <SectionIntro
            id="score-title"
            eyebrow="The Credo Score"
            title="One number. Four pillars. No guesswork."
            lead="Each pillar is scored from 0 to 100 from what you actually log: your lifts against strength standards for your age and sex, your Zone 2 minutes and VO₂ max, your warm-ups and mobility work, your protein. The Credo Score weights them into one number you can move."
          />
          <div className="mk-reveal mt-10 flex items-center gap-5 rounded-card border border-border p-5">
            <ScoreRing
              score={EMPTY_COMPOSITE}
              pillars={EMPTY_PILLARS}
              size={96}
              label="Example score with cardio not yet logged"
              animate={false}
            />
            <p className="text-15 text-text-2 text-pretty">
              <span className="font-semibold text-text">No data, no number.</span> A pillar you
              haven&apos;t logged stays empty and is left out of the score, never guessed. The app
              tells you what to log to earn it.
            </p>
          </div>
        </div>

        <div className="mk-reveal flex flex-col justify-center gap-14">
          <figure>
            <figcaption className="label-caps text-text-3">How the pillars are weighted</figcaption>
            <div className="mt-5 flex h-3 gap-1" aria-hidden>
              {PILLAR_ORDER.map((p) => (
                <div
                  key={p}
                  className={cn("rounded-full", PILLAR_DOT[p])}
                  style={{ flexGrow: PILLAR_WEIGHTS[p], flexBasis: 0 }}
                />
              ))}
            </div>
            <ul className="mt-4 flex gap-1">
              {PILLAR_ORDER.map((p) => (
                <li
                  key={p}
                  className="min-w-0"
                  style={{ flexGrow: PILLAR_WEIGHTS[p], flexBasis: 0 }}
                >
                  <p className="font-display display-tight text-44 text-text">
                    {PILLAR_WEIGHTS[p]}
                    <span className="text-22 text-text-3">%</span>
                  </p>
                  <p className="truncate text-13 text-text-2">{PILLAR_LABEL[p]}</p>
                </li>
              ))}
            </ul>
          </figure>

          <figure>
            <figcaption className="label-caps text-text-3">Where you stand</figcaption>
            <ol className="mt-5 grid grid-cols-5 gap-1">
              {TIERS.map((t, i) => (
                <li key={t.label} className="min-w-0">
                  <div
                    aria-hidden
                    className="h-1.5 rounded-full bg-text"
                    style={{ opacity: 0.14 + i * 0.2 }}
                  />
                  <p className="mt-3 truncate text-13 font-semibold text-text max-sm:text-11">
                    {t.label}
                  </p>
                  <p className="font-mono text-13 text-text-3 max-sm:text-11">
                    {t.min}–{t.max}
                  </p>
                </li>
              ))}
            </ol>
          </figure>
        </div>
      </Container>
    </Section>
  );
}
