"use client";

import { useMemo, useState } from "react";
import { BarChart3, ChevronLeft, ChevronRight } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { Button } from "@/components/ui/button";
import { BarChart } from "@/components/charts/bar-chart";
import { useUserData } from "@/data/hooks";
import { useNow, useUnits } from "@/lib/app-hooks";
import { blockStatus, displayMassValue, loggedVolume, type MovementPattern, type MuscleGroup, type WeekVolume } from "@/domain";
import { muscleLabel, PATTERN_LABEL } from "@/components/exercises/labels";
import { cn } from "@/lib/cn";
import { blockLine, setsNumber } from "@/lib/programming";
import { HardSetNote, VolumeBars, VolumeLegend } from "./volume-bars";

const WEEKS = 12;
const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** `/app/progress/volume`: weekly hard sets per muscle over time, patterns, totals and the block. */
export function VolumeScreen() {
  const { data, loading } = useUserData();
  const now = useNow();
  // Rounded to the minute so the selectors recompute once a minute; they are inclusive to the minute's end.
  const minute = Math.floor(now / 60_000) * 60_000;
  const { mass: unit } = useUnits();
  const logged = useMemo(() => (loading || minute === 0 ? null : loggedVolume(data, { asOf: minute, weeks: WEEKS })), [data, loading, minute]);
  const block = useMemo(() => (loading || minute === 0 ? null : blockStatus(data, minute)), [data, loading, minute]);
  const [picked, setPicked] = useState<number | null>(null);
  const [muscle, setMuscle] = useState<MuscleGroup>("back");

  if (!logged) return <Screen><PageHeader title="Volume" back="/app/progress" size="md" /></Screen>;
  const weeks = logged.weeks;
  const hasAny = weeks.some((w) => w.workingSets > 0);
  const index = picked ?? weeks.length - 1;
  const week = weeks[index]!;

  return (
    <Screen>
      <PageHeader title="Volume" eyebrow="Strength" description="Hard sets per muscle, week by week, against the band that builds muscle and strength." back="/app/progress" size="md" />
      {!hasAny ? (
        <EmptyState icon={<BarChart3 />} title="No sets logged yet" body="Finish a strength session and your weekly volume shows up here." action={<Button variant="ember" href="/app/train">Go to Train</Button>} />
      ) : (
        <div className="flex flex-col gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
          <div className="flex min-w-0 flex-col gap-10">
            <section aria-labelledby="vol-week">
              <div className="flex items-center justify-between gap-2 pb-3">
                <IconButton label="Previous week" icon={<ChevronLeft />} disabled={index === 0} onClick={() => setPicked(index - 1)} className="-ml-2.5" />
                <div className="min-w-0 text-center">
                  <h2 id="vol-week" className="text-17 font-semibold text-text" data-testid="volume-week-label">
                    {index === weeks.length - 1 ? "This week" : `Week of ${dayFmt.format(week.start)}`}
                  </h2>
                  <p className="text-13 text-text-2">
                    <span className="font-mono text-text">{week.sessions}</span> {week.sessions === 1 ? "session" : "sessions"} · <span className="font-mono text-text">{setsNumber(week.hardSets)}</span> hard sets
                    {week.deload ? " · deload" : ""}
                  </p>
                </div>
                <IconButton label="Next week" icon={<ChevronRight />} disabled={index === weeks.length - 1} onClick={() => setPicked(index + 1)} className="-mr-2.5" />
              </div>
              <div className="rounded-card border border-border bg-surface p-4">
                <VolumeBars
                  label="Hard sets per muscle"
                  rows={week.muscles.map((m) => ({ muscle: m.muscle, sets: m.sets, min: m.min, max: m.max, excluded: m.status === "excluded" }))}
                  onSelect={setMuscle}
                />
                <div className="mt-3 border-t border-border pt-3">
                  <VolumeLegend />
                </div>
              </div>
            </section>

            <MuscleTrend weeks={weeks} muscle={muscle} index={index} onMuscle={setMuscle} />

            <PatternList week={week} />
          </div>

          <div className="flex min-w-0 flex-col gap-10">
            {block ? <BlockStrip block={block} /> : null}
            <section aria-labelledby="vol-totals">
              <h2 id="vol-totals" className="pb-3 label-caps text-text-2">
                Working sets per week
              </h2>
              <div className="rounded-card border border-border bg-surface p-4">
                <BarChart label="Working sets per week" tone="strength" highlightIndex={index} data={weeks.map((w) => ({ label: weekLabel(w), value: w.workingSets || null }))} height={140} />
              </div>
              <h2 className="pt-6 pb-3 label-caps text-text-2">Volume load per week</h2>
              <div className="rounded-card border border-border bg-surface p-4">
                <BarChart
                  label={`Volume load per week in ${unit}`}
                  tone="strength"
                  highlightIndex={index}
                  formatValue={(v) => `${Math.round(v / 1000)}k`}
                  data={weeks.map((w) => ({ label: weekLabel(w), value: w.volumeLoadKg ? displayMassValue(w.volumeLoadKg, unit) : null }))}
                  height={140}
                />
                <p className="mt-2 text-13 text-text-3">Load × reps, in {unit}. Bodyweight counts only added load; holds and carries count as sets, not load.</p>
              </div>
            </section>
            <HardSetNote />
          </div>
        </div>
      )}
    </Screen>
  );
}

function weekLabel(w: WeekVolume): string {
  return String(new Date(w.start).getDate());
}

function MuscleTrend({ weeks, muscle, index, onMuscle }: { weeks: WeekVolume[]; muscle: MuscleGroup; index: number; onMuscle: (m: MuscleGroup) => void }) {
  const rows = weeks.map((w) => w.muscles.find((m) => m.muscle === muscle)!);
  const band = rows[rows.length - 1]!;
  const max = Math.max(band.max * 1.3, ...rows.map((r) => r.sets), 4);
  const y = (v: number) => `${(v / max) * 100}%`;
  const options = weeks[weeks.length - 1]!.muscles.filter((m) => m.status !== "excluded").map((m) => m.muscle);
  return (
    <section aria-labelledby="vol-trend">
      <div className="flex items-center justify-between gap-3 pb-3">
        <h2 id="vol-trend" className="label-caps text-text-2">
          {muscleLabel(muscle)} over {weeks.length} weeks
        </h2>
        <label className="relative">
          <span className="sr-only">Muscle</span>
          <select
            value={muscle}
            onChange={(e) => onMuscle(e.target.value as MuscleGroup)}
            className="min-h-11 appearance-none rounded-control border border-border bg-surface pr-8 pl-3 text-16 text-text"
          >
            {options.map((m) => (
              <option key={m} value={m}>
                {muscleLabel(m)}
              </option>
            ))}
          </select>
          <ChevronRight aria-hidden className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 rotate-90 text-text-3" />
        </label>
      </div>
      <div className="rounded-card border border-border bg-surface p-4">
        <div
          role="img"
          aria-label={`${muscleLabel(muscle)} hard sets per week: ${rows.map((r) => setsNumber(r.sets)).join(", ")}. Band ${setsNumber(band.min)} to ${setsNumber(band.max)}.`}
          className="relative h-36"
        >
          <div className="absolute inset-x-0 rounded-[4px] bg-border-strong/25" style={{ bottom: y(band.min), height: `calc(${y(band.max)} - ${y(band.min)})` }} />
          <span className="absolute right-0 font-mono text-11 text-text-3" style={{ bottom: `calc(${y(band.max)} + 2px)` }}>
            {setsNumber(band.min)}–{setsNumber(band.max)}
          </span>
          <div className="absolute inset-0 flex items-end gap-1.5">
            {rows.map((r, i) => (
              <div key={i} className="flex h-full min-w-0 flex-1 flex-col justify-end">
                <div className={cn("w-full rounded-t-[3px]", i === index ? "bg-strength" : "bg-strength/45")} style={{ height: y(r.sets) }} />
              </div>
            ))}
          </div>
        </div>
        <div className="mt-1.5 flex gap-1.5">
          {weeks.map((w, i) => (
            <span key={w.week} className={cn("min-w-0 flex-1 text-center font-mono text-11", i === index ? "text-text" : "text-text-3")}>
              {w.deload ? "D" : weekLabel(w)}
            </span>
          ))}
        </div>
        <p className="mt-2 text-13 text-text-3">The shaded band is your weekly target. D marks a deload week.</p>
      </div>
    </section>
  );
}

const PATTERNS: MovementPattern[] = ["squat", "lunge", "hinge", "push", "pull", "carry", "core", "power", "isolation"];

function PatternList({ week }: { week: WeekVolume }) {
  const peak = Math.max(1, ...PATTERNS.map((p) => week.patterns[p]));
  return (
    <section aria-labelledby="vol-patterns">
      <h2 id="vol-patterns" className="pb-3 label-caps text-text-2">
        Sets per movement pattern
      </h2>
      <ul className="grid grid-cols-1 gap-x-6 gap-y-1.5 rounded-card border border-border bg-surface p-4 sm:grid-cols-2">
        {PATTERNS.map((p) => (
          <li key={p} className="flex min-h-7 items-center gap-3">
            <span className="w-20 shrink-0 text-13 text-text">{PATTERN_LABEL[p]}</span>
            <span aria-hidden className="h-1.5 min-w-0 flex-1 rounded-full bg-surface-2">
              <span className="block h-full rounded-full bg-text-2" style={{ width: `${(week.patterns[p] / peak) * 100}%` }} />
            </span>
            <span className="w-8 shrink-0 text-right font-mono text-13 text-text">{week.patterns[p]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function BlockStrip({ block }: { block: NonNullable<ReturnType<typeof blockStatus>> }) {
  const line = blockLine(block);
  const hist = block.history.slice(-11);
  const KIND: Record<string, string> = { training: "Training week", light: "Light week (count restarted)", deload: "Deload week", empty: "No training", cut: "Deload skipped" };
  return (
    <section aria-labelledby="vol-block">
      <h2 id="vol-block" className="pb-3 label-caps text-text-2">
        Current block
      </h2>
      <div className="rounded-card border border-border bg-surface p-4">
        {line ? (
          <>
            <p className="text-17 font-semibold text-text">
              Block {block.blockNumber} · {line.title}
            </p>
            <p className="text-13 text-text-2">{line.line}</p>
          </>
        ) : null}
        <ol aria-label="Recent weeks" className="mt-3 flex gap-1">
          {hist.map((h) => (
            <li
              key={h.start}
              title={KIND[h.kind]}
              aria-label={`Week of ${dayFmt.format(h.start)}: ${KIND[h.kind]}`}
              className={cn(
                "flex h-8 min-w-0 flex-1 items-center justify-center rounded-[6px] font-mono text-11",
                h.kind === "training" && "bg-strength/55 text-text",
                h.kind === "deload" && "border border-strength bg-transparent text-strength-ink",
                h.kind === "light" && "bg-strength-track text-text-2",
                (h.kind === "empty" || h.kind === "cut") && "border border-dashed border-border text-text-3",
              )}
            >
              {h.kind === "deload" ? "D" : h.kind === "light" ? "L" : h.kind === "empty" ? "–" : ""}
            </li>
          ))}
          <li aria-label="This week" className="flex h-8 min-w-0 flex-1 items-center justify-center rounded-[6px] border-2 border-text font-mono text-11 text-text">
            {block.isDeload ? "D" : "Now"}
          </li>
        </ol>
        <p className="mt-3 text-13 text-text-2">{block.detail}</p>
        <p className="mt-2 text-11 text-text-3">D deload · L light week · – no training</p>
      </div>
    </section>
  );
}
