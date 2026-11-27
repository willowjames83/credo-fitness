import type { Pillar } from "@/domain/types";
import { PillarGlyph } from "./pillar-glyph";
import { Container, Section } from "./section";

const POINTS: { pillar: Pillar; title: string; body: string }[] = [
  {
    pillar: "strength",
    title: "It sets every weight.",
    body: "An adaptive plan for your equipment and schedule. Each lift moves up, holds or eases off.",
  },
  {
    pillar: "cardio",
    title: "Cardio, stability and protein, built in.",
    body: "Zone 2 and VO₂ max, guided intervals, warm-ups from each session, one protein number.",
  },
  {
    pillar: "stability",
    title: "One honest score.",
    body: "Four pillars, weighted, recomputed from what you log. Works offline in the gym.",
  },
];

/** What Credo does, in three points. */
export function Proof() {
  return (
    <Section labelledBy="proof-title" className="pt-4 md:pt-8">
      <Container>
        <h2 id="proof-title" className="sr-only">
          What Credo does
        </h2>
        <ul className="grid gap-10 md:grid-cols-3 md:gap-8">
          {POINTS.map((p) => (
            <li key={p.title} className="mk-reveal border-t border-border pt-6">
              <PillarGlyph pillar={p.pillar} size={24} />
              <h3 className="mt-5 font-display display-tight text-30 text-text text-balance">
                {p.title}
              </h3>
              <p className="mt-2 text-15 text-text-2 text-pretty">{p.body}</p>
            </li>
          ))}
        </ul>
      </Container>
    </Section>
  );
}
