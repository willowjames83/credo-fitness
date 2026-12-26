import type { Pillar } from "@/domain";
import { SCORE_RING_ORDER } from "@/components/charts/score-ring";

const NAME: Record<Pillar, string> = {
  strength: "Strength",
  cardio: "Cardio",
  stability: "Stability",
  nutrition: "Nutrition",
};
const INK: Record<Pillar, string> = {
  strength: "text-ember-ink",
  cardio: "text-cardio-ink",
  stability: "text-stability-ink",
  nutrition: "text-nutrition-ink",
};

/** What Credo is, in one line for the welcome screen: the four pillars, in their colours. */
export function PillarNames() {
  return (
    <figure>
      <figcaption className="flex flex-wrap justify-center gap-x-3 gap-y-1 label-caps">
        <span className="sr-only">Four pillars make one Credo Score: </span>
        {SCORE_RING_ORDER.map((p) => (
          <span key={p} className={INK[p]}>
            {NAME[p]}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
