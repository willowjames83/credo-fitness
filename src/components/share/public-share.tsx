import { displayMassValue, formatDuration, type TrainingGoal } from "@/domain";
import { formatShortDistance, type ProgramShareSnapshot, type WorkoutShareSnapshot } from "@/domain/coach";
import { PhotoHeader } from "@/components/exercises/movement-photo";
import { Button } from "@/components/ui/button";
import { programPhoto } from "@/lib/movement-photos";
import { formatCardDate } from "./card-model";
import { UseProgramButton } from "./use-program-button";

/**
 * The body of a public share page (`/s/[code]`): server-rendered from the stored snapshot. No
 * private data is reachable from here; everything shown is in the snapshot.
 */

const GOAL: Record<TrainingGoal, string> = {
  longevity: "Longevity",
  build_muscle: "Muscle",
  increase_strength: "Strength",
  get_lean: "Lean",
  general_fitness: "General fitness",
};

function n(v: number) {
  return v.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="label-caps text-text-2">{children}</p>;
}

function StatBlock({ label, value, unit, accent }: { label: string; value: string; unit?: string; accent?: boolean }) {
  return (
    <div className="min-w-0">
      <p className={`font-display display-tight text-44 ${accent ? "text-ember-ink" : "text-text"}`}>
        {value}
        {unit ? <span className="ml-1 font-mono text-15 text-text-2">{unit}</span> : null}
      </p>
      <p className="mt-1 label-caps text-text-3">{label}</p>
    </div>
  );
}

export function PublicWorkout({ snapshot }: { snapshot: WorkoutShareSnapshot }) {
  const { mass, distance } = snapshot.units;
  const minutes = snapshot.durationS ? Math.round(snapshot.durationS / 60) : null;
  const set = (b: WorkoutShareSnapshot["exercises"][number]["best"]) => {
    if (!b) return "—";
    const load = b.massKg > 0 ? `${n(displayMassValue(b.massKg, mass))} ${mass}` : "";
    if (b.reps) return load ? `${load} × ${b.reps}` : `${b.reps} reps`;
    if (b.distanceM) return `${load ? `${load} × ` : ""}${formatShortDistance(b.distanceM, distance)}`;
    if (b.durationS) return `${load ? `${load} · ` : ""}${formatDuration(b.durationS)}`;
    return load || "—";
  };
  return (
    <article className="flex flex-col gap-8">
      <header>
        <Eyebrow>
          Shared workout · {formatCardDate(snapshot.startedAt)}
        </Eyebrow>
        <h1 className="mt-2 font-display display-tight text-44 text-balance text-text sm:text-72">{snapshot.name}</h1>
      </header>

      <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        {minutes ? <StatBlock label="Minutes" value={String(minutes)} /> : null}
        <StatBlock label="Volume" value={Math.round(displayMassValue(snapshot.volumeKg, mass)).toLocaleString("en-US")} unit={mass} />
        <StatBlock label="Sets" value={String(snapshot.sets)} />
        <StatBlock label={snapshot.prCount === 1 ? "PR" : "PRs"} value={String(snapshot.prCount)} accent={snapshot.prCount > 0} />
      </div>

      {snapshot.exercises.length ? (
        <section aria-labelledby="exercises">
          <h2 id="exercises" className="mb-3 text-17 font-semibold text-text">
            Exercises
          </h2>
          <ul className="divide-y divide-border rounded-card border border-border bg-surface">
            {snapshot.exercises.map((e, i) => (
              <li key={i} className="flex items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-15 text-text">{e.name}</span>
                  <span className="text-13 text-text-3">
                    {e.sets} {e.sets === 1 ? "set" : "sets"}
                  </span>
                </span>
                {e.pr ? (
                  <span className="rounded-full bg-ember-tint px-2 py-0.5 text-11 font-semibold tracking-wide text-ember-ink uppercase">PR</span>
                ) : null}
                <span className="shrink-0 font-mono text-15 text-text-2">{set(e.best)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {snapshot.prs.length ? (
        <section aria-labelledby="prs">
          <h2 id="prs" className="mb-3 text-17 font-semibold text-text">
            Personal records
          </h2>
          <ul className="flex flex-col gap-2">
            {snapshot.prs.map((p, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 text-15">
                <span className="text-text">{p.exercise}</span>
                <span className="font-mono text-text-2">
                  {p.kind === "reps"
                    ? `${n(Math.round(displayMassValue(p.massKg, mass)))} ${mass} × ${p.reps}, best set`
                    : `e1RM ${n(Math.round(displayMassValue(p.e1rmKg, mass)))} ${mass}`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}

const TRACK_UNIT: Record<string, string> = { duration: " s", carry: " m" };

export function PublicProgram({ code, snapshot }: { code: string; snapshot: ProgramShareSnapshot }) {
  const photo = programPhoto(snapshot);
  const heading = (
    <>
      <Eyebrow>Shared program · {snapshot.days.length} days a week</Eyebrow>
      <h1 className="mt-2 font-display display-tight text-44 text-balance text-text sm:text-72">{snapshot.name}</h1>
    </>
  );
  return (
    <article className="flex flex-col gap-8">
      <header>
        {photo ? (
          <PhotoHeader photo={photo} className="-mx-gutter h-88 sm:mx-0 sm:h-[440px] sm:rounded-card">
            {heading}
          </PhotoHeader>
        ) : (
          heading
        )}
        {snapshot.summary ? <p className="mt-3 max-w-prose text-17 text-text-2">{snapshot.summary}</p> : null}
        <ul className="mt-4 flex flex-wrap gap-2 text-13 text-text-2">
          <li className="rounded-full border border-border px-3 py-1">{GOAL[snapshot.goal]}</li>
          <li className="rounded-full border border-border px-3 py-1 capitalize">{snapshot.difficulty}</li>
          {snapshot.blockWeeks ? (
            <li className="rounded-full border border-border px-3 py-1">Deload after every {snapshot.blockWeeks} weeks</li>
          ) : null}
        </ul>
      </header>

      <div className="flex flex-col gap-3 sm:flex-row">
        <UseProgramButton code={code} snapshot={snapshot} />
      </div>

      <ol className="flex flex-col gap-3" aria-label="Training days">
        {snapshot.days.map((day, i) => (
          <li key={i} className="rounded-card border border-border bg-surface">
            <h2 className="flex items-baseline gap-2 border-b border-border px-4 py-3 text-15 font-semibold text-text">
              <span className="font-mono text-13 text-text-3">{i + 1}</span>
              {day.label}
            </h2>
            <ul className="divide-y divide-border">
              {day.exercises.map((e, j) => (
                <li key={j} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1 truncate text-15 text-text">{e.name}</span>
                  <span className="shrink-0 font-mono text-13 text-text-2">
                    {e.sets} × {e.repMin === e.repMax ? e.repMin : `${e.repMin}–${e.repMax}`}
                    {TRACK_UNIT[e.tracking] ?? ""}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {snapshot.description ? <p className="max-w-prose text-15 text-text-2">{snapshot.description}</p> : null}
      {snapshot.omittedExercises > 0 ? (
        <p className="text-13 text-text-3">
          {snapshot.omittedExercises} custom {snapshot.omittedExercises === 1 ? "exercise isn't" : "exercises aren't"} included.
        </p>
      ) : null}
    </article>
  );
}

export function StartFreeCard() {
  return (
    <aside className="rounded-card bg-surface-2 px-5 py-6">
      <p className="font-display display-tight text-30 text-balance text-text">Train for the body you need at 80.</p>
      <p className="mt-2 max-w-prose text-15 text-text-2">
        Strength, cardio, stability and protein, planned and scored in one place.
      </p>
      <Button href="/app" variant="primary" size="lg" className="mt-5">
        Start free
      </Button>
    </aside>
  );
}
