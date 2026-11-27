"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { Button, IconButton, ListGroup, ListRow, PageHeader, SectionHeader, Skeleton } from "@/components/ui";
import { useUserData } from "@/data/hooks";
import { useNow } from "@/lib/app-hooks";
import {
  addDaysToKey,
  currentProteinTargetG,
  dayKey,
  nutritionScore,
  type DayKey,
  type ProteinEntry,
} from "@/domain";
import { loggedAtFor } from "@/domain/nutrition/pacing";
import { BrowserOnly } from "@/components/app/browser-only";
import { addEntry, sortPresets } from "./actions";
import { CustomAmountSheet } from "./custom-sheet";
import { EntryList } from "./entry-list";
import { longDayLabel, relativeDayLabel } from "./format";
import { LookupSheet } from "./lookup-sheet";
import { PresetsSheet } from "./presets-sheet";
import { ProteinHero } from "./protein-hero";
import { QuickAdd } from "./quick-add";
import { ProteinTargetRow } from "./target-card";
import { ProteinWeekCard } from "./week-card";

export interface AddRequest {
  grams: number;
  label?: string | null;
  sourceId?: string | null;
}

/** The Protein tab: today's ring, one-tap adds, entries, the week and the target. */
export function ProteinScreen() {
  return (
    <BrowserOnly fallback={<ProteinSkeleton />}>
      <ProteinScreenInner />
    </BrowserOnly>
  );
}

function ProteinSkeleton() {
  return (
    <div className="flex flex-col gap-6 pt-16" aria-busy="true">
      <Skeleton className="h-10 w-40 rounded-control" />
      <Skeleton className="mx-auto size-52 rounded-full" />
      <Skeleton className="h-15 rounded-control" />
      <Skeleton className="h-40 rounded-card" />
    </div>
  );
}

function ProteinScreenInner() {
  const { data, loading } = useUserData();
  const now = useNow(30_000);
  const today = dayKey(now);
  const [selected, setSelected] = useState<DayKey | null>(null);
  const day = selected && selected < today ? selected : today;
  const isToday = day === today;

  // Optimistic copies of entries whose write has not landed in the live query yet.
  const [pending, setPending] = useState<ProteinEntry[]>([]);
  const [pulse, setPulse] = useState<{ key: number; grams: number } | null>(null);
  const [sheet, setSheet] = useState<"custom" | "lookup" | "presets" | null>(null);

  const liveIds = useMemo(
    () => new Set(data.proteinEntries.map((e) => e.id)),
    [data.proteinEntries],
  );
  // Once the live query has an entry, drop its optimistic copy, so a later delete of that entry
  // does not bring the copy back.
  if (pending.some((p) => liveIds.has(p.id))) setPending(pending.filter((p) => !liveIds.has(p.id)));

  const entries = useMemo(
    () => [...data.proteinEntries, ...pending.filter((p) => !liveIds.has(p.id))],
    [data.proteinEntries, pending, liveIds],
  );
  const dayEntries = useMemo(
    () => entries.filter((e) => e.day === day).sort((a, b) => a.loggedAt - b.loggedAt),
    [entries, day],
  );
  const eaten = dayEntries.reduce((a, e) => a + e.grams, 0);
  const target = currentProteinTargetG(data, isToday ? now : loggedAtFor(day, now));
  const presets = useMemo(() => sortPresets(data.proteinPresets), [data.proteinPresets]);

  function add(req: AddRequest) {
    const loggedAt = loggedAtFor(day, Date.now());
    const { id } = addEntry(
      { day, loggedAt, grams: req.grams, label: req.label, sourceId: req.sourceId },
      { onUndo: (undone) => setPending((list) => list.filter((p) => p.id !== undone)) },
    );
    const stamp = Date.now();
    setPending((list) => [
      ...list,
      {
        id,
        createdAt: stamp,
        updatedAt: stamp,
        deletedAt: null,
        day,
        loggedAt,
        grams: Math.round(req.grams * 10) / 10,
        label: req.label ?? null,
        sourceId: req.sourceId ?? null,
      },
    ]);
    setPulse({ key: stamp, grams: req.grams });
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(8);
  }

  if (loading) return <ProteinSkeleton />;

  const hasAnyEntries = data.proteinEntries.length > 0;

  return (
    <>
      <PageHeader title="Protein" eyebrow={longDayLabel(day)} />

      <nav aria-label="Day" className="-mt-1 mb-2 flex items-center justify-between gap-2">
        <IconButton
          label="Previous day"
          icon={<ChevronLeft />}
          onClick={() => setSelected(addDaysToKey(day, -1))}
        />
        <div className="flex min-w-0 flex-1 flex-col items-center">
          <span className="text-15 font-semibold text-text" aria-live="polite">
            {relativeDayLabel(day, today)}
          </span>
          {!isToday ? (
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="hit-area text-13 font-semibold text-text-2 underline decoration-border-strong underline-offset-4 hover:text-text"
            >
              Back to today
            </button>
          ) : null}
        </div>
        <IconButton
          label="Next day"
          icon={<ChevronRight />}
          disabled={isToday}
          onClick={() => setSelected(addDaysToKey(day, 1))}
        />
      </nav>

      <ProteinHero eaten={eaten} target={target} isToday={isToday} now={now} pulse={pulse} />

      <section aria-labelledby="add-heading" className="mt-6">
        {isToday ? (
          <h2 id="add-heading" className="sr-only">
            Add protein
          </h2>
        ) : (
          <SectionHeader
            title={<span id="add-heading">{`Add to ${relativeDayLabel(day, today).toLowerCase()}`}</span>}
          />
        )}
        <QuickAdd presets={presets} onAdd={add} onManagePresets={() => setSheet("presets")} />
        <div className="mt-1 grid grid-cols-2 gap-2">
          <Button
            variant="ghost"
            size="md"
            leadingIcon={<Plus />}
            onClick={() => setSheet("custom")}
          >
            Custom
          </Button>
          <Button
            variant="ghost"
            size="md"
            leadingIcon={<Search />}
            onClick={() => setSheet("lookup")}
          >
            Look up food
          </Button>
        </div>
      </section>

      <EntryList
        entries={dayEntries}
        total={eaten}
        dayLabel={relativeDayLabel(day, today)}
        presets={presets}
        isToday={isToday}
        hasAnyEntries={hasAnyEntries}
      />

      <div className="mt-8 grid gap-4 md:grid-cols-2 md:items-start md:gap-6">
        <ProteinWeekCard
          data={data}
          entries={entries}
          today={today}
          now={now}
          target={currentProteinTargetG(data, now)}
        />
        <ListGroup className="md:mt-9">
          <NutritionScoreRow data={data} entries={entries} now={now} />
          <ProteinTargetRow data={data} now={now} />
        </ListGroup>
      </div>

      <CustomAmountSheet
        open={sheet === "custom"}
        onOpenChange={(o) => setSheet(o ? "custom" : null)}
        onAdd={add}
        presets={presets}
      />
      <LookupSheet
        open={sheet === "lookup"}
        onOpenChange={(o) => setSheet(o ? "lookup" : null)}
        onAdd={add}
        presets={presets}
      />
      <PresetsSheet
        open={sheet === "presets"}
        onOpenChange={(o) => setSheet(o ? "presets" : null)}
        presets={presets}
      />
    </>
  );
}

/** The nutrition score as one row; its breakdown lives on the Nutrition pillar page. */
function NutritionScoreRow({
  data,
  entries,
  now,
}: {
  data: ReturnType<typeof useUserData>["data"];
  entries: ProteinEntry[];
  now: number;
}) {
  const score = useMemo(
    () => nutritionScore({ ...data, proteinEntries: entries }, now),
    [data, entries, now],
  );
  return (
    <ListRow
      href="/app/progress/nutrition"
      title="Nutrition score"
      trailing={
        <span className="font-mono text-15 text-text tabular-nums" data-testid="nutrition-score">
          {score.score ?? "—"}
        </span>
      }
    />
  );
}
