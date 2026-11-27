"use client";

import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { Plus, Search } from "lucide-react";
import { useUserData } from "@/data/hooks";
import { Chip } from "@/components/ui/chip";
import { TextField } from "@/components/ui/text-field";
import { Button } from "@/components/ui/button";
import { avoidedIds, MUSCLE_GROUPS, searchExercises, type ExerciseDefinition, type Id, type MuscleGroup } from "@/domain";
import { ExerciseRow } from "./exercise-row";
import { useActiveGym } from "./use-gym";

/**
 * Search the whole library (built-in and custom) with muscle filters and an "At my gym"
 * toggle. Used by the add-exercise and swap sheets and by the program editor.
 */
export function ExercisePicker({
  onPick,
  exclude,
  pickLabel = "Add",
  suggestions,
  suggestionsTitle,
  onCreateCustom,
  initialMuscle = null,
}: {
  onPick: (exercise: ExerciseDefinition) => void;
  exclude?: ReadonlySet<Id>;
  /** Verb for the row's accessible name: "Add Bench press". */
  pickLabel?: string;
  /** Shown above the search results when there is no query (e.g. swap alternatives). */
  suggestions?: ExerciseDefinition[];
  suggestionsTitle?: ReactNode;
  onCreateCustom?: () => void;
  initialMuscle?: MuscleGroup | null;
}) {
  const { data } = useUserData();
  const { equipment } = useActiveGym();
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<MuscleGroup | null>(initialMuscle);
  const [atGym, setAtGym] = useState(equipment != null);
  const q = useDeferredValue(query);
  const avoided = useMemo(() => new Set(avoidedIds(data)), [data]);

  const results = useMemo(
    () =>
      searchExercises({
        query: q,
        muscle,
        equipment: atGym ? equipment : null,
        custom: data.customExercises,
      }).filter((e) => !exclude?.has(e.id)),
    [q, muscle, atGym, equipment, data.customExercises, exclude],
  );

  const showSuggestions = !q && !muscle && suggestions && suggestions.length > 0;

  return (
    <div className="flex flex-col gap-3">
      <TextField
        label="Search exercises"
        hideLabel
        placeholder="Search by name"
        type="search"
        autoComplete="off"
        enterKeyHint="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        leading={<Search aria-hidden className="size-[18px]" />}
      />
      <div className="-mx-gutter flex gap-2 overflow-x-auto px-gutter py-0.5 [scrollbar-width:none] md:-mx-6 md:px-6" role="group" aria-label="Filters">
        {equipment ? (
          <Chip pressed={atGym} onPressedChange={setAtGym}>
            At my gym
          </Chip>
        ) : null}
        {MUSCLE_GROUPS.map((m) => (
          <Chip key={m.id} pressed={muscle === m.id} onPressedChange={(on) => setMuscle(on ? m.id : null)}>
            {m.label}
          </Chip>
        ))}
      </div>

      {showSuggestions ? (
        <section aria-label="Suggestions">
          {suggestionsTitle ? <h3 className="mb-1.5 label-caps text-text-2">{suggestionsTitle}</h3> : null}
          <div className="overflow-hidden rounded-card border border-border [&>*+*]:border-t [&>*+*]:border-border">
            {suggestions.map((e) => (
              <ExerciseRow key={e.id} exercise={e} onSelect={() => onPick(e)} selectLabel={`${pickLabel} ${e.name}`} />
            ))}
          </div>
        </section>
      ) : null}

      <section aria-label="All exercises">
        {showSuggestions ? <h3 className="mb-1.5 label-caps text-text-2">All exercises</h3> : null}
        {results.length === 0 ? (
          <p className="rounded-card border border-dashed border-border px-4 py-6 text-center text-15 text-text-2">
            No exercise matches{q ? ` “${q}”` : ""}.{atGym ? " Try turning off “At my gym”." : ""}
          </p>
        ) : (
          <div className="overflow-hidden rounded-card border border-border [&>*+*]:border-t [&>*+*]:border-border">
            {results.map((e) => (
              <ExerciseRow
                key={e.id}
                exercise={e}
                avoided={avoided.has(e.id)}
                windowed
                onSelect={() => onPick(e)}
                selectLabel={`${pickLabel} ${e.name}`}
              />
            ))}
          </div>
        )}
      </section>
      {onCreateCustom ? (
        <Button variant="secondary" leadingIcon={<Plus />} onClick={onCreateCustom} block>
          Create a custom exercise
        </Button>
      ) : null}
    </div>
  );
}
