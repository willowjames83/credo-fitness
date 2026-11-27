"use client";

import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Heart, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { IconButton } from "@/components/ui/icon-button";
import { TextField } from "@/components/ui/text-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Chip, ChipGroup } from "@/components/ui/chip";
import { Sheet } from "@/components/ui/sheet";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Screen } from "@/components/app/screen";
import { useUserData } from "@/data/hooks";
import {
  ALL_EQUIPMENT,
  ALL_PATTERNS,
  MUSCLE_GROUPS,
  avoidedIds,
  exerciseUsage,
  favoriteIds,
  getExercise,
  searchExercises,
  sortByMostUsed,
  sortByRecentlyUsed,
  type Equipment,
  type ExerciseDefinition,
  type MovementPattern,
  type MuscleGroup,
} from "@/domain";
import { cn } from "@/lib/cn";
import { CustomExerciseSheet } from "./custom-exercise-sheet";
import { ExerciseRow } from "./exercise-row";
import { EQUIPMENT_LABEL, PATTERN_LABEL, exerciseMeta, muscleLabel } from "./labels";
import { useActiveGym } from "./use-gym";

type View = "all" | "favorites" | "avoided";
type Sort = "az" | "most" | "recent";

/** `/app/train/exercises`: search, filter, favourites shelf, browse by muscle. */
export function LibraryScreen() {
  const { data, loading } = useUserData();
  const { equipment: gymEquipment, gym } = useActiveGym();
  const [query, setQuery] = useState("");
  const q = useDeferredValue(query);
  const [view, setView] = useState<View>("all");
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [uses, setUses] = useState<Equipment | null>(null);
  const [pattern, setPattern] = useState<MovementPattern | null>(null);
  const [atGym, setAtGym] = useState(false);
  const [sort, setSort] = useState<Sort>("az");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const favs = useMemo(() => favoriteIds(data), [data]);
  const avoided = useMemo(() => new Set(avoidedIds(data)), [data]);
  const usage = useMemo(() => exerciseUsage(data.workouts), [data.workouts]);

  const results = useMemo(() => {
    let list = searchExercises({ query: q, muscle, uses, pattern, equipment: atGym ? gymEquipment : null, custom: data.customExercises });
    if (view === "favorites") list = list.filter((e) => favs.includes(e.id));
    if (view === "avoided") list = list.filter((e) => avoided.has(e.id));
    if (sort !== "az" || !q) {
      const byId = new Map(list.map((e) => [e.id, e]));
      const ids = list.map((e) => e.id);
      const ordered =
        sort === "most" ? sortByMostUsed(ids, usage) : sort === "recent" ? sortByRecentlyUsed(ids, usage) : [...ids].sort((a, b) => byId.get(a)!.name.localeCompare(byId.get(b)!.name));
      list = ordered.map((id) => byId.get(id)!);
    }
    return list;
  }, [q, muscle, uses, pattern, atGym, gymEquipment, data.customExercises, view, favs, avoided, sort, usage]);

  const favDefs = favs.map((id) => getExercise(id, data.customExercises)).filter((d): d is ExerciseDefinition => !!d);
  const filterCount = [muscle, uses, pattern].filter(Boolean).length + (atGym ? 1 : 0);
  const browsing = !q && filterCount === 0 && view === "all";

  return (
    <Screen>
      <PageHeader
        title="Exercises"
        back="/app/train"
        actions={<IconButton label="New custom exercise" icon={<Plus />} onClick={() => setCreating(true)} />}
      >
        <div className="flex flex-col gap-3">
          <TextField
            label="Search exercises"
            hideLabel
            type="search"
            placeholder="Search 230+ exercises"
            autoComplete="off"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            leading={<Search aria-hidden className="size-[18px]" />}
          />
          <SegmentedControl
            label="Show"
            size="sm"
            value={view}
            onValueChange={(v) => setView(v as View)}
            options={[
              { value: "all", label: "All" },
              { value: "favorites", label: "Favourites" },
              { value: "avoided", label: "Don’t recommend" },
            ]}
          />
          <div className="-mx-gutter flex items-center gap-2 overflow-x-auto px-gutter py-0.5 [scrollbar-width:none] lg:-mx-8 lg:px-8">
            <Chip pressed={filtersOpen || filterCount > 0} onPressedChange={() => setFiltersOpen(true)} icon={<SlidersHorizontal />}>
              Filters{filterCount ? ` · ${filterCount}` : ""}
            </Chip>
            {gymEquipment ? (
              <Chip pressed={atGym} onPressedChange={setAtGym}>
                At my gym
              </Chip>
            ) : null}
            {muscle ? <ActiveChip label={muscleLabel(muscle)} onClear={() => setMuscle(null)} /> : null}
            {uses ? <ActiveChip label={EQUIPMENT_LABEL[uses]} onClear={() => setUses(null)} /> : null}
            {pattern ? <ActiveChip label={PATTERN_LABEL[pattern]} onClear={() => setPattern(null)} /> : null}
          </div>
        </div>
      </PageHeader>

      {loading ? (
        <div className="flex flex-col gap-2">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-15 w-full" />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {browsing ? (
            <>
              <section aria-labelledby="fav-shelf">
                <h2 id="fav-shelf" className="mb-3 label-caps text-text-2">
                  Favourites
                </h2>
                {favDefs.length === 0 ? (
                  <p className="flex items-center gap-2 rounded-card border border-dashed border-border px-4 py-4 text-15 text-text-2">
                    <Heart aria-hidden className="size-4 shrink-0" /> Tap the heart on any exercise. Favourites win their slot whenever Credo plans a session.
                  </p>
                ) : (
                  <ul className="-mx-gutter flex snap-x scroll-px-5 gap-3 overflow-x-auto px-gutter pb-1 [scrollbar-width:none] lg:-mx-8 lg:px-8">
                    {favDefs.map((d) => (
                      <li key={d.id} className="snap-start">
                        <Link
                          href={`/app/train/exercises/${encodeURIComponent(d.id)}`}
                          className="flex h-24 w-40 flex-col justify-between rounded-card border border-border bg-surface p-3 active:bg-surface-2"
                        >
                          <Heart aria-hidden className="size-4 fill-ember text-ember" strokeWidth={0} />
                          <span>
                            <span className="line-clamp-2 text-15 leading-tight font-medium text-text">{d.name}</span>
                            <span className="mt-0.5 block truncate text-11 text-text-2">{exerciseMeta(d)}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section aria-labelledby="by-muscle">
                <h2 id="by-muscle" className="mb-3 label-caps text-text-2">
                  Browse by muscle
                </h2>
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {MUSCLE_GROUPS.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => setMuscle(m.id)}
                        className="flex h-13 w-full items-center justify-center rounded-control border border-border bg-surface text-15 font-medium text-text active:bg-surface-2"
                      >
                        {m.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ) : null}

          <section aria-labelledby="all-ex">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="all-ex" className="label-caps text-text-2">
                {browsing ? "All exercises" : "Results"} <span className="font-mono text-text-3">{results.length}</span>
              </h2>
              <label className="flex items-center gap-1 text-13 text-text-2">
                <span className="sr-only">Sort</span>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as Sort)}
                  className="h-9 rounded-control bg-transparent pr-1 text-right text-13 font-semibold text-text"
                  style={{ fontSize: 16 }}
                >
                  <option value="az">A–Z</option>
                  <option value="most">Most used</option>
                  <option value="recent">Recently used</option>
                </select>
              </label>
            </div>
            {results.length === 0 ? (
              <EmptyResults view={view} query={q} onClear={() => (setQuery(""), setMuscle(null), setUses(null), setPattern(null), setAtGym(false))} onCreate={() => setCreating(true)} />
            ) : (
              <div className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
                {results.map((e) => {
                  const u = usage.get(e.id);
                  return (
                    <ExerciseRow
                      key={e.id}
                      exercise={e}
                      href={`/app/train/exercises/${encodeURIComponent(e.id)}`}
                      avoided={avoided.has(e.id)}
                      windowed
                      detail={sort !== "az" && u ? `${exerciseMeta(e)} · ${u.sessions}×` : undefined}
                    />
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      <Sheet
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        title="Filters"
        footer={
          <Button variant="primary" size="lg" block onClick={() => setFiltersOpen(false)}>
            Show {results.length} {results.length === 1 ? "exercise" : "exercises"}
          </Button>
        }
      >
        <div className="flex flex-col gap-6">
          {gym ? <Switch checked={atGym} onCheckedChange={setAtGym} label="At my gym" description={`Only what ${gym.name} has`} /> : null}
          <FilterGroup label="Muscle">
            <ChipGroup label="Muscle" value={muscle} onValueChange={(v) => setMuscle(v as MuscleGroup | null)}>
              {MUSCLE_GROUPS.map((m) => (
                <Chip key={m.id} value={m.id}>
                  {m.label}
                </Chip>
              ))}
            </ChipGroup>
          </FilterGroup>
          <FilterGroup label="Equipment">
            <ChipGroup label="Equipment" value={uses} onValueChange={(v) => setUses(v as Equipment | null)}>
              {ALL_EQUIPMENT.map((e) => (
                <Chip key={e} value={e}>
                  {EQUIPMENT_LABEL[e]}
                </Chip>
              ))}
            </ChipGroup>
          </FilterGroup>
          <FilterGroup label="Movement">
            <ChipGroup label="Movement" value={pattern} onValueChange={(v) => setPattern(v as MovementPattern | null)}>
              {ALL_PATTERNS.map((p) => (
                <Chip key={p} value={p}>
                  {PATTERN_LABEL[p]}
                </Chip>
              ))}
            </ChipGroup>
          </FilterGroup>
          <Select<Sort>
            label="Sort"
            value={sort}
            onValueChange={setSort}
            options={[
              { value: "az", label: "A–Z" },
              { value: "most", label: "Most used" },
              { value: "recent", label: "Recently used" },
            ]}
          />
        </div>
      </Sheet>
      <CustomExerciseSheet open={creating} onOpenChange={setCreating} initialName={query} />
    </Screen>
  );
}

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 label-caps text-text-2">{label}</legend>
      {children}
    </fieldset>
  );
}

function ActiveChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={`Remove filter ${label}`}
      className={cn("inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-text bg-text pr-2.5 pl-3.5 text-13 font-semibold text-bg")}
    >
      {label}
      <X aria-hidden className="size-3.5" />
    </button>
  );
}

function EmptyResults({ view, query, onClear, onCreate }: { view: View; query: string; onClear: () => void; onCreate: () => void }) {
  if (view === "favorites" && !query) {
    return <p className="rounded-card border border-dashed border-border px-4 py-6 text-15 text-text-2">No favourites yet. Tap the heart on any exercise.</p>;
  }
  if (view === "avoided" && !query) {
    return <p className="rounded-card border border-dashed border-border px-4 py-6 text-15 text-text-2">Nothing marked “Don’t recommend”. Use it on an exercise’s page to keep it out of your plans.</p>;
  }
  return (
    <div className="flex flex-col items-start gap-3 rounded-card border border-dashed border-border px-4 py-6">
      <p className="text-15 text-text-2">No exercise matches{query ? ` “${query}”` : " these filters"}.</p>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" onClick={onClear}>
          Clear filters
        </Button>
        <Button variant="ghost" size="sm" leadingIcon={<Plus />} onClick={onCreate}>
          Create {query ? `“${query}”` : "an exercise"}
        </Button>
      </div>
    </div>
  );
}
