"use client";

import { useMemo } from "react";
import { sessionVolume, type CustomExercise, type MassUnit, type Workout } from "@/domain";
import { muscleLabel } from "@/components/exercises/labels";
import { volumeText } from "@/components/workout/format";
import { musclesByRegion, setsNumber } from "@/lib/programming";

/** What one session added: hard sets per muscle, working and hard sets, and volume load. */
export function SessionVolumeCard({ workout, custom, unit }: { workout: Workout; custom: readonly CustomExercise[]; unit: MassUnit }) {
  const v = useMemo(() => sessionVolume(workout, custom), [workout, custom]);
  const order = musclesByRegion();
  const muscles = order.filter((m) => v.muscles[m] > 0);
  if (v.workingSets === 0) return null;
  const peak = Math.max(1, ...muscles.map((m) => v.muscles[m]));
  return (
    <section aria-labelledby={`sv-${workout.id}`} data-testid="session-volume">
      <h2 id={`sv-${workout.id}`} className="mb-3 label-caps text-text-2">
        What this session added
      </h2>
      <div className="rounded-card border border-border bg-surface p-4">
        <p className="text-15 text-text-2">
          <span className="font-mono text-text">{v.hardSets}</span> hard sets of <span className="font-mono text-text">{v.workingSets}</span> working sets ·{" "}
          <span className="font-mono text-text">{volumeText(v.volumeLoadKg, unit)}</span> moved
          {v.isDeload ? " · deload" : ""}
        </p>
        {muscles.length > 0 ? (
          <ul aria-label="Hard sets per muscle" className="mt-3 grid grid-cols-2 gap-x-5 gap-y-1.5">
            {muscles.map((m) => (
              <li key={m} className="flex items-center gap-2">
                <span className="w-[76px] shrink-0 truncate text-13 text-text">{muscleLabel(m)}</span>
                <span aria-hidden className="h-1.5 min-w-0 flex-1 rounded-full bg-surface-2">
                  <span className="block h-full rounded-full bg-strength" style={{ width: `${(v.muscles[m] / peak) * 100}%` }} />
                </span>
                <span className="w-8 shrink-0 text-right font-mono text-13 text-text">{setsNumber(v.muscles[m])}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
