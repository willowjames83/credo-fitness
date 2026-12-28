"use client";

import { Check, CornerDownRight } from "lucide-react";
import { SUPERSET_TRANSITION_S, nextSetIndex } from "@/domain/engine/logging";
import { isMetcon, type ExerciseDefinition, type Id, type MassUnit, type Workout } from "@/domain";
import { cn } from "@/lib/cn";
import { restText, setText } from "./format";

/**
 * A superset presented as one unit: A1 then A2 (then A3), each with its rounds done and the next
 * set's numbers, the short rest between partners and the longer one after the round. The focused
 * partner is highlighted; tap another to jump to it. A metcon reads the same way, straight through.
 */
export function PairStrip({
  list,
  block,
  focusIndex,
  labels,
  defOf,
  unit,
  onSelect,
}: {
  list: Workout["exercises"];
  block: number[];
  focusIndex: number;
  labels: Map<Id, string>;
  defOf: (id: Id) => ExerciseDefinition | undefined;
  unit: MassUnit;
  onSelect: (id: Id) => void;
}) {
  const members = block.map((i) => list[i]!);
  const rounds = Math.max(...members.map((e) => e.sets.filter((s) => s.kind === "working").length));
  const done = Math.min(...members.map((e) => e.sets.filter((s) => s.kind === "working" && s.completedAt).length));
  const last = members[members.length - 1]!;
  const metcon = isMetcon(last);
  const letter = (labels.get(members[0]!.id) ?? "A").slice(0, 1);
  return (
    <section aria-label={metcon ? "Metcon" : `Superset ${letter}`} className="mb-5 rounded-card border border-border bg-surface p-3" data-testid="pair-strip">
      <div className="px-1 pb-2">
        <p className="label-caps text-text-2">
          {metcon ? "Metcon" : `Superset ${letter}`} · round <span className="font-mono">{Math.min(rounds, done + 1)}</span> of <span className="font-mono">{rounds}</span>
        </p>
        <p className="mt-0.5 text-13 text-text-3">
          {metcon ? "No rest inside a round" : <><span className="font-mono">{restText(SUPERSET_TRANSITION_S)}</span> between partners</>}, <span className="font-mono">{restText(last.target.restS)}</span> after the round
        </p>
      </div>
      <ol className="flex flex-col">
        {members.map((e, k) => {
          const def = defOf(e.exerciseId);
          const i = nextSetIndex(e);
          const s = i >= 0 ? e.sets[i]! : null;
          const working = e.sets.filter((x) => x.kind === "working");
          const doneHere = working.filter((x) => x.completedAt).length;
          const current = block[k] === focusIndex;
          const complete = !e.skipped && working.length > 0 && doneHere === working.length;
          return (
            <li key={e.id}>
              {k > 0 ? (
                <p aria-hidden className="flex items-center gap-1.5 py-0.5 pl-3 text-11 text-text-3">
                  <CornerDownRight className="size-3" /> then
                </p>
              ) : null}
              <button
                type="button"
                onClick={() => onSelect(e.id)}
                aria-current={current ? "step" : undefined}
                className={cn(
                  "flex min-h-12 w-full items-center gap-3 rounded-control px-2.5 text-left transition-colors",
                  current ? "bg-surface-2" : "active:bg-surface-2",
                )}
              >
                <span
                  className={cn(
                    "flex h-7 min-w-9 items-center justify-center rounded-full px-1.5 font-mono text-13",
                    current ? "bg-text text-bg" : complete ? "bg-surface-2 text-text-2" : "border border-border text-text-2",
                  )}
                >
                  {complete ? <Check aria-hidden className="size-3.5" strokeWidth={3} /> : labels.get(e.id)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-15", current ? "font-semibold text-text" : "text-text")}>{def?.name ?? "Exercise"}</span>
                </span>
                <span className="shrink-0 text-right font-mono text-13 text-text-2">
                  {s && s.kind === "working" ? setText(s, def?.tracking, unit) : complete ? "Done" : s ? "Warm-up" : ""}
                  <span className="ml-2 text-text-3">
                    {doneHere}/{working.length}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
