"use client";

import { useMemo, useState } from "react";
import { BarChart3, ChevronLeft, ChevronRight, Info } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet } from "@/components/ui/sheet";
import { BarChart } from "@/components/charts/bar-chart";
import { LineChart } from "@/components/charts/line-chart";
import { volumeText } from "@/components/workout/format";
import { useUserData } from "@/data/hooks";
import { useNow, useUnits } from "@/lib/app-hooks";
import {
  blockStatus,
  displayMassValue,
  getExercise,
  loggedContributors,
  loggedVolume,
  type MassUnit,
  type MovementPattern,
  type MuscleGroup,
  type WeekVolume,
} from "@/domain";
import { muscleLabel, PATTERN_LABEL } from "@/components/exercises/labels";
import { cn } from "@/lib/cn";
import { BAND_STATUS_LABEL, setsNumber } from "@/lib/programming";
import { HardSetNote, VolumeBars, VolumeLegend } from "./volume-bars";
import { BlockStrip } from "@/components/workout/block-strip";

const WEEKS = 12;
const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/**
 * `/app/progress/volume`: how much you lifted and whether each muscle got the right amount. The
 * week's pounds lead (each workout or each week over 12 weeks), then one dense line per muscle
 * against its band; tap one for what fed it and its 12-week trend. Patterns and sets share one
 * trends panel; the hard-set definition sits behind the info button.
 */
export function VolumeScreen() {
  const { data, loading } = useUserData();
  const now = useNow();
  // Rounded to the minute so the selectors recompute once a minute; they are inclusive to the minute's end.
  const minute = Math.floor(now / 60_000) * 60_000;
  const { mass: unit } = useUnits();
  const logged = useMemo(() => (loading || minute === 0 ? null : loggedVolume(data, { asOf: minute, weeks: WEEKS })), [data, loading, minute]);
  const block = useMemo(() => (loading || minute === 0 ? null : blockStatus(data, minute)), [data, loading, minute]);
  const [picked, setPicked] = useState<number | null>(null);
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [info, setInfo] = useState(false);

  const header = (
    <PageHeader
      title="Volume"
      back="/app/progress"
      size="md"
      actions={<IconButton label="What counts as a hard set" icon={<Info />} onClick={() => setInfo(true)} />}
    />
  );
  if (!logged) return <Screen>{header}</Screen>;
  const weeks = logged.weeks;
  const hasAny = weeks.some((w) => w.workingSets > 0);
  const index = picked ?? weeks.length - 1;
  const week = weeks[index]!;

  return (
    <Screen>
      {header}
      {!hasAny ? (
        <EmptyState icon={<BarChart3 />} title="No sets logged yet" body="Finish a strength session and your weekly volume shows up here." action={<Button variant="ember" href="/app/train">Go to Train</Button>} />
      ) : (
        <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
          <section aria-labelledby="vol-week" className="min-w-0">
            <div className="flex items-center justify-between gap-2 pb-2">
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
            <Lifted weeks={weeks} index={index} unit={unit} />
            <div className="mt-4 rounded-card border border-border bg-surface px-4 py-2">
              <VolumeBars
                label="Hard sets per muscle"
                variant="row"
                rows={week.muscles.map((m) => ({ muscle: m.muscle, sets: m.sets, min: m.min, max: m.max, excluded: m.status === "excluded" }))}
                onSelect={setMuscle}
              />
              <div className="mt-1 border-t border-border py-2.5">
                <VolumeLegend />
              </div>
            </div>
          </section>

          <div className="flex min-w-0 flex-col gap-8">
            {block ? <BlockStrip block={block} /> : null}
            <Trends weeks={weeks} index={index} />
          </div>
        </div>
      )}

      <MuscleSheet weeks={weeks} index={index} muscle={muscle} onClose={() => setMuscle(null)} />

      <Sheet open={info} onOpenChange={setInfo} title="Hard sets">
        <HardSetNote className="text-15" />
        <p className="mt-3 text-15 text-text-2">
          The shaded band is your weekly target for each muscle. Volume load is load × reps, in {unit}: bodyweight counts only added load; holds and carries count as sets, not load.
        </p>
        <p className="mt-3 text-13 text-text-3">Block weeks: D deload · L light week · – no training.</p>
      </Sheet>
    </Screen>
  );
}

type LiftedView = "workout" | "week";

/**
 * Pounds (or kilograms) lifted: load × reps, the chosen week's total, then each workout over the
 * 12 weeks as a line (deload sessions as hollow marks, lighter on purpose) or each week as bars.
 */
function Lifted({ weeks, index, unit }: { weeks: WeekVolume[]; index: number; unit: MassUnit }) {
  const [view, setView] = useState<LiftedView>("workout");
  const week = weeks[index]!;
  const sessions = weeks.flatMap((w) => w.sessionsDetail).filter((s) => s.volumeLoadKg > 0);
  const point = (s: (typeof sessions)[number]) => ({ x: s.startedAt, y: displayMassValue(s.volumeLoadKg, unit) });
  const line = sessions.filter((s) => !s.isDeload).map(point);
  const marks = sessions.filter((s) => s.isDeload).map(point);
  const k = (v: number) => (v >= 10_000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));
  const workouts = week.sessionsDetail.filter((s) => s.volumeLoadKg > 0).length;
  return (
    <section aria-labelledby="vol-lifted" className="rounded-card border border-border bg-surface p-4">
      <h3 id="vol-lifted" className="label-caps text-text-2">
        Lifted
      </h3>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2" data-testid="volume-lifted">
        <span className="font-mono text-30 text-text">{volumeText(week.volumeLoadKg, unit)}</span>
        <span className="text-13 text-text-2">{workouts === 0 ? "nothing loaded" : `${workouts} ${workouts === 1 ? "workout" : "workouts"}`}</span>
      </p>
      <SegmentedControl
        label="Lifted per"
        size="sm"
        className="mt-3"
        value={view}
        onValueChange={setView}
        options={[
          { value: "workout", label: "Each workout" },
          { value: "week", label: "Each week" },
        ]}
      />
      <div className="mt-3">
        {view === "workout" ? (
          sessions.length > 0 ? (
            <LineChart
              label={`${unit} lifted per workout over ${weeks.length} weeks${line.length ? `, from ${Math.round(line[0]!.y)} to ${Math.round(line.at(-1)!.y)}` : ""}`}
              series={{ label: `${unit} lifted`, points: line }}
              marks={marks}
              tone="strength"
              height={180}
              formatX={(x) => dayFmt.format(x)}
              formatY={k}
            />
          ) : (
            <p className="py-6 text-center text-13 text-text-2">Log a loaded set and each workout shows here.</p>
          )
        ) : (
          <BarChart
            label={`${unit} lifted per week`}
            tone="strength"
            highlightIndex={index}
            formatValue={k}
            data={weeks.map((w) => ({ label: weekLabel(w), value: w.volumeLoadKg ? displayMassValue(w.volumeLoadKg, unit) : null }))}
            height={180}
          />
        )}
      </div>
    </section>
  );
}

function weekLabel(w: WeekVolume): string {
  return String(new Date(w.start).getDate());
}

/** One muscle: what fed it in the chosen week and its 12-week trend against the band. */
function MuscleSheet({ weeks, index, muscle, onClose }: { weeks: WeekVolume[]; index: number; muscle: MuscleGroup | null; onClose: () => void }) {
  const { data } = useUserData();
  const now = useNow();
  const week = weeks[index]!;
  const row = muscle ? week.muscles.find((m) => m.muscle === muscle) : undefined;
  const list = useMemo(
    () => (muscle ? loggedContributors(data, week.start, muscle, Math.floor(now / 60_000) * 60_000) : []),
    [data, week.start, muscle, now],
  );
  return (
    <Sheet
      open={muscle !== null}
      onOpenChange={(o) => !o && onClose()}
      title={muscle && row ? `${muscleLabel(muscle)} · ${setsNumber(row.sets)} sets` : "Muscle"}
      description={row ? `Band ${setsNumber(row.min)}–${setsNumber(row.max)} a week · ${BAND_STATUS_LABEL[row.status]}` : undefined}
    >
      {muscle ? (
        <div className="flex flex-col gap-6">
          {list.length === 0 ? (
            <p className="text-15 text-text-2">Nothing logged that week trains it directly.</p>
          ) : (
            <ul aria-label="What fed it" className="overflow-hidden rounded-card border border-border [&>*+*]:border-t [&>*+*]:border-border">
              {list.map((c) => (
                <li key={c.exerciseId} className="flex items-baseline gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-15 font-medium text-text">{getExercise(c.exerciseId, data.customExercises)?.name ?? c.exerciseId}</p>
                    <p className="text-13 text-text-2">
                      {c.sets} {c.sets === 1 ? "set" : "sets"} × {c.credit === 1 ? "1 (main muscle)" : "½ (helper)"}
                    </p>
                  </div>
                  <span className="font-mono text-15 text-text">{setsNumber(c.hardSets)}</span>
                </li>
              ))}
            </ul>
          )}
          <MuscleTrend weeks={weeks} muscle={muscle} index={index} />
        </div>
      ) : null}
    </Sheet>
  );
}

function MuscleTrend({ weeks, muscle, index }: { weeks: WeekVolume[]; muscle: MuscleGroup; index: number }) {
  const rows = weeks.map((w) => w.muscles.find((m) => m.muscle === muscle)!);
  const band = rows[rows.length - 1]!;
  const max = Math.max(band.max * 1.3, ...rows.map((r) => r.sets), 4);
  const y = (v: number) => `${(v / max) * 100}%`;
  return (
    <section aria-labelledby="vol-trend">
      <h3 id="vol-trend" className="pb-3 label-caps text-text-2">
        {weeks.length} weeks
      </h3>
      <div
        role="img"
        aria-label={`${muscleLabel(muscle)} hard sets per week: ${rows.map((r) => setsNumber(r.sets)).join(", ")}. Band ${setsNumber(band.min)} to ${setsNumber(band.max)}.`}
        className="relative h-32"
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
      <div aria-hidden className="mt-1.5 flex gap-1.5">
        {weeks.map((w, i) => (
          <span key={w.week} className={cn("min-w-0 flex-1 text-center font-mono text-11", i === index ? "text-text" : "text-text-3")}>
            {w.deload ? "D" : weekLabel(w)}
          </span>
        ))}
      </div>
    </section>
  );
}

const PATTERNS: MovementPattern[] = ["squat", "lunge", "hinge", "push", "pull", "carry", "core", "power", "isolation"];
type TrendView = "patterns" | "sets";

/** Patterns (the chosen week) and working sets per week: one panel, one switch. */
function Trends({ weeks, index }: { weeks: WeekVolume[]; index: number }) {
  const [view, setView] = useState<TrendView>("patterns");
  const week = weeks[index]!;
  const peak = Math.max(1, ...PATTERNS.map((p) => week.patterns[p]));
  return (
    <section aria-labelledby="vol-trends">
      <h2 id="vol-trends" className="pb-3 label-caps text-text-2">
        Trends
      </h2>
      <div className="rounded-card border border-border bg-surface p-4">
        <SegmentedControl
          label="Trend"
          size="sm"
          value={view}
          onValueChange={setView}
          options={[
            { value: "patterns", label: "Patterns" },
            { value: "sets", label: "Sets" },
          ]}
        />
        <div className="mt-4">
          {view === "patterns" ? (
            <ul aria-label="Sets per movement pattern" className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-1">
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
          ) : (
            <BarChart label="Working sets per week" tone="strength" highlightIndex={index} data={weeks.map((w) => ({ label: weekLabel(w), value: w.workingSets || null }))} height={180} />
          )}
        </div>
      </div>
    </section>
  );
}

