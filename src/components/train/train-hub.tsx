"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Heart, LayoutList, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionHeader } from "@/components/ui/section-header";
import { Sheet } from "@/components/ui/sheet";
import { Screen } from "@/components/app/screen";
import { ExerciseThumb, PhotoHeader } from "@/components/exercises/movement-photo";
import { useUserData } from "@/data/hooks";
import { useNow, useUnits } from "@/lib/app-hooks";
import { sessionPhoto } from "@/lib/movement-photos";
import {
  briefRationale,
  buildWorkout,
  favoriteIds,
  getExercise,
  isCompletedSession,
  nextSession,
  regionRecovery,
  startOfIsoWeek,
  throughMinute,
  weekVolumeSummary,
  workoutsAsOf,
  type UserData,
  type Workout,
} from "@/domain";
import { elapsedSeconds, supersetLabels } from "@/domain/engine/logging";
import { formatClock } from "@/domain/engine/rest-timer";
import { activeWorkoutOf, SESSION_PATH } from "@/components/workout/session-store";
import { muscleLabel } from "@/components/exercises/labels";
import { cn } from "@/lib/cn";
import { plannedSession, plannedSessionsPerWeek } from "@/lib/session-plan";
import { SessionPreviewSheet } from "./session-preview-sheet";
import { ChangeSessionSheet } from "./change-session-sheet";
import { RecoverySummary } from "./recovery-summary";
import { ThisWeekVolume } from "@/components/volume/week-volume";
import { BlockNote } from "@/components/workout/block-note";
import { BlockSheet } from "@/components/workout/block-strip";
import { blockLine, prescriptionEffort, prescriptionLine, setsNumber, supersetStructure } from "@/lib/programming";

/** `/app/train` (Strength): "What is my session today? Start it." Then the week, recovery, links. */
export function TrainHub() {
  const { loading } = useUserData();
  // Time-dependent content renders only on the client, after local data has loaded.
  return loading ? <HubSkeleton /> : <HubContent />;
}

function HubContent() {
  const { data } = useUserData();
  const t = useNow(1000);
  const minute = Math.floor(t / 60_000) * 60_000;
  const active = activeWorkoutOf(data);
  const next = useMemo(() => nextSession(data, minute), [data, minute]);
  const recovery = useMemo(
    () => regionRecovery(data.workouts.filter((w) => w.status === "completed"), minute, { custom: data.customExercises }),
    [data.workouts, data.customExercises, minute],
  );

  return (
    <Screen>
      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-10">
        <div className="flex min-w-0 flex-col gap-8">
          {active ? <ResumeCard workout={active} now={t} /> : null}
          {next ? <NextSessionCard data={data} next={next} now={minute} hasActive={!!active} /> : <NoPlan data={data} hasActive={!!active} />}
          {next ? <WeekStrip data={data} now={minute} /> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-8">
          <RecoverySummary recovery={recovery} now={minute} />
          <nav aria-label="More in Strength">
            <ul className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
              {next ? <VolumeRow data={data} now={minute} /> : null}
              <HubLink href="/app/train/programs" title="Programs" value={next?.program.name} />
              <HubLink href="/app/train/exercises" title="Exercise library" />
              <HubLink href="/app/progress/history" title="History" />
            </ul>
          </nav>
        </div>
      </div>
    </Screen>
  );
}

/** No active program: choose one, or train today anyway (a one-off session or an empty workout). */
function NoPlan({ data, hasActive }: { data: UserData; hasActive: boolean }) {
  const [changing, setChanging] = useState(false);
  const [preview, setPreview] = useState<Workout | null>(null);
  return (
    <>
      <EmptyState
        icon={<LayoutList />}
        title="No program yet"
        body="Pick a plan and Credo lines up every session for you."
        action={
          <>
            <Button variant="ember" href="/app/train/programs">
              Choose a program
            </Button>
            {!hasActive ? (
              <Button variant="ghost" onClick={() => setChanging(true)}>
                Build a session for today
              </Button>
            ) : null}
          </>
        }
      />
      <ChangeSessionSheet open={changing} onOpenChange={setChanging} data={data} next={null} onEdit={setPreview} />
      <SessionPreviewSheet open={preview !== null} onOpenChange={(o) => !o && setPreview(null)} initial={preview} />
    </>
  );
}

function HubLink({ href, title, value }: { href: string; title: string; value?: string }) {
  return (
    <li>
      <Link href={href} className="flex min-h-13 items-center gap-3 px-4 active:bg-surface-2">
        <span className="flex-1 text-15 font-medium text-text">{title}</span>
        {value ? <span className="max-w-[55%] truncate text-13 text-text-2">{value}</span> : null}
        <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" />
      </Link>
    </li>
  );
}

/** This week's volume in one row; the per-muscle table opens in a sheet. */
function VolumeRow({ data, now }: { data: UserData; now: number }) {
  const [open, setOpen] = useState(false);
  const s = useMemo(() => weekVolumeSummary(data, now), [data, now]);
  if (!s) return null;
  const off = [...s.below, ...s.above];
  const band =
    off.length === 0
      ? "all muscles in band"
      : off.length === 1
        ? `${muscleLabel(off[0]!)} ${s.below.length ? "under" : "over"} band`
        : `${off.length} muscles outside band`;
  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="flex min-h-13 w-full items-center gap-3 px-4 py-2 text-left active:bg-surface-2"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-15 font-medium text-text">Volume this week</span>
          <span className="truncate text-13 text-text-2">
            <span className="font-mono" data-testid="week-hard-sets">
              {setsNumber(s.logged)}
            </span>{" "}
            of <span className="font-mono">{setsNumber(s.planned)}</span> hard sets · {band}
          </span>
        </span>
        <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" />
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="Volume this week">
        {open ? <ThisWeekVolume data={data} now={now} /> : null}
      </Sheet>
    </li>
  );
}

function ResumeCard({ workout, now }: { workout: Workout; now: number }) {
  const sets = workout.exercises.reduce((a, e) => a + e.sets.filter((s) => s.completedAt).length, 0);
  return (
    <section
      aria-label="Workout in progress"
      className="flex items-center gap-4 rounded-card border border-ember/40 bg-ember-tint px-4 py-4"
    >
      <span className="relative flex size-3 shrink-0">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-ember opacity-40 motion-reduce:hidden" />
        <span className="relative inline-flex size-3 rounded-full bg-ember" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-15 font-semibold text-text">{workout.name}</p>
        <p className="font-mono text-13 text-text-2">
          {formatClock(elapsedSeconds(workout.startedAt, now))} · {sets} {sets === 1 ? "set" : "sets"} done
        </p>
      </div>
      <Button variant="ember" href={SESSION_PATH} leadingIcon={<Play />}>
        Resume
      </Button>
    </section>
  );
}

function NextSessionCard({
  data,
  next,
  now,
  hasActive,
}: {
  data: UserData;
  next: NonNullable<ReturnType<typeof nextSession>>;
  now: number;
  hasActive: boolean;
}) {
  const router = useRouter();
  const { mass: unit } = useUnits();
  const [preview, setPreview] = useState<Workout | null>(null);
  const [changing, setChanging] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [blockOpen, setBlockOpen] = useState(false);
  const { workout: planned, minutes } = useMemo(() => plannedSession(data, next, now), [data, next, now]);
  const favs = useMemo(() => new Set(favoriteIds(data)), [data]);
  const labels = supersetLabels(planned.exercises);
  const structure = supersetStructure(planned.exercises);
  const requested = data.preferences?.sessionMinutes ?? null;
  const block = next.deload ? blockLine(next.deload) : null;
  const welcome = !!next.layoff && next.layoff.tier !== "none" && next.layoff.firstWeek;

  const photo = sessionPhoto(planned.exercises, data.customExercises);
  const heading = (
    <>
      <h2 id="next-session-title" className="font-display display-tight text-44 text-text">
        {next.day.label}
      </h2>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-15 text-text-2 [&>span]:whitespace-nowrap">
        <span>
          <span className="font-mono" data-testid="session-minutes">{`~${minutes} min`}</span>
          {requested && next.program.source === "adaptive" ? <span className="text-text-3"> of {requested}</span> : null}
        </span>
        <span aria-hidden className="text-text-3">
          ·
        </span>
        <span>
          <span className="font-mono">{planned.exercises.length}</span> exercises
        </span>
        {structure ? (
          <>
            <span aria-hidden className="text-text-3">
              ·
            </span>
            <span data-testid="superset-structure">{structure}</span>
          </>
        ) : null}
        {block && !block.isDeload ? (
          <>
            <span aria-hidden className="text-text-3">
              ·
            </span>
            <button
              type="button"
              data-testid="block-position"
              aria-haspopup="dialog"
              onClick={() => setBlockOpen(true)}
              className="hit-area rounded-control text-text-2 underline decoration-border-strong decoration-dotted underline-offset-4 hover:text-text"
            >
              {block.title}
            </button>
          </>
        ) : null}
      </p>
    </>
  );

  return (
    <section aria-labelledby="next-session-title">
      {photo ? (
        <PhotoHeader photo={photo} className="-mx-gutter h-88 sm:mx-0 sm:rounded-card">
          {heading}
        </PhotoHeader>
      ) : (
        heading
      )}
      {block?.isDeload || welcome ? <BlockNote status={next.deload} layoff={next.layoff} className="mt-4" /> : null}
      <BlockSheet block={next.deload} open={blockOpen} onOpenChange={setBlockOpen} />
      {block && !block.isDeload && block.notable ? <p className="mt-1 text-13 text-text-2">{block.detail}</p> : null}

      <div className="mt-5 flex flex-col gap-2">
        <Button
          variant="ember"
          size="lg"
          block
          leadingIcon={<Play />}
          disabled={hasActive}
          onClick={() => router.push(`${SESSION_PATH}?start=next`)}
        >
          {hasActive ? "Finish your current workout first" : "Start workout"}
        </Button>
        <div className="flex flex-wrap justify-center gap-x-1">
          <QuietAction label="Preview & edit" disabled={hasActive} onClick={() => setPreview(buildFresh(data, next))} />
          <QuietAction label="Change session" disabled={hasActive} onClick={() => setChanging(true)} />
        </div>
      </div>

      <ol className="mt-3 overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
        {planned.exercises.map((e, i) => {
          const def = getExercise(e.exerciseId, data.customExercises);
          const effort = prescriptionEffort(e);
          const tag = labels.get(e.id);
          const joined = !!tag && i > 0 && planned.exercises[i - 1]!.supersetGroup === e.supersetGroup;
          const name = def?.name ?? e.exerciseId;
          const open = openId === e.id;
          const brief = briefRationale(e);
          return (
            <li key={e.id} className={cn(joined && "!border-t-0")}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : e.id)}
                className={cn("flex w-full items-center gap-3 px-3 py-2 text-left active:bg-surface-2", joined && "pt-0")}
              >
                <ExerciseThumb exercise={def} />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1.5 text-15 font-medium text-text">
                    {tag ? <span className="shrink-0 font-mono text-13 font-normal text-text-2">{tag}</span> : null}
                    <span className="truncate">{name}</span>
                    {favs.has(e.exerciseId) ? (
                      <Heart aria-label="Favourite" className="size-3.5 shrink-0 fill-ember text-ember" strokeWidth={0} />
                    ) : null}
                  </span>
                  <span className="mt-0.5 block font-mono text-13 text-text-2" data-testid="prescription">
                    {prescriptionLine(e, unit, def)}
                  </span>
                </span>
              </button>
              {open ? (
                <div className="pr-4 pb-3 pl-18 text-13 text-text-2" data-testid="exercise-reason">
                  {brief ? <p className="font-medium text-text">{brief}</p> : null}
                  {e.rationale && e.rationale !== brief ? <p className="mt-1">{e.rationale}</p> : null}
                  {effort ? <p className="mt-1">Effort: {effort}</p> : null}
                  {!brief && !e.rationale && !effort ? <p>As planned.</p> : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <SessionPreviewSheet open={preview !== null} onOpenChange={(o) => !o && setPreview(null)} initial={preview} />
      <ChangeSessionSheet open={changing} onOpenChange={setChanging} data={data} next={next} onEdit={setPreview} />
    </section>
  );
}

function buildFresh(data: UserData, next: NonNullable<ReturnType<typeof nextSession>>): Workout {
  return buildWorkout(data, {
    programDay: next.day,
    program: next.program,
    week: next.week,
    isDeload: next.isDeload,
    now: Date.now(),
    newId: () => crypto.randomUUID(),
  });
}

function QuietAction({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <Button variant="ghost" size="sm" onClick={onClick} disabled={disabled}>
      {label}
    </Button>
  );
}

/** This week's sessions of the active program: done, next, upcoming. */
function WeekStrip({ data, now }: { data: UserData; now: number }) {
  const next = nextSession(data, now);
  if (!next) return null;
  const weekStart = startOfIsoWeek(now);
  // Every completed session this week, whichever program it came from — the same count as Today.
  const done = workoutsAsOf(data.workouts, throughMinute(now) - 1)
    .filter((w) => isCompletedSession(w) && w.startedAt >= weekStart)
    .sort((a, b) => a.startedAt - b.startedAt);
  const perWeek = plannedSessionsPerWeek(data, next);
  const remaining = Math.max(0, perWeek - done.length);
  const days = next.program.days;
  const cells = [
    ...done.map((w) => ({ key: w.id, label: w.name.replace(/ · Deload$/, ""), state: "done" as const, when: w.startedAt })),
    ...Array.from({ length: remaining }, (_, k) => ({
      key: `u${k}`,
      label: days[(next.dayIndex + k) % days.length]!.label,
      state: k === 0 ? ("next" as const) : ("upcoming" as const),
      when: null as number | null,
    })),
  ];
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short" });
  return (
    <section aria-label="This week">
      <SectionHeader
        title="This week"
        action={
          <span className="font-mono text-13 text-text-2">
            {done.length} of {perWeek}
          </span>
        }
      />
      <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(cells.length, 6)}, minmax(0, 1fr))` }}>
        {cells.map((c) => (
          <li
            key={c.key}
            className={cn(
              "flex min-h-13 flex-col justify-center gap-0.5 rounded-control border px-2.5 py-1.5",
              c.state === "done" && "border-border bg-surface-2",
              c.state === "next" && "border-text bg-surface",
              c.state === "upcoming" && "border-dashed border-border",
            )}
          >
            <span className={cn("label-caps", c.state === "next" ? "text-ember-ink" : "text-text-3")}>
              {c.state === "done" && c.when ? weekday.format(c.when) : c.state === "next" ? "Next" : "Later"}
            </span>
            <span className={cn("truncate text-13 leading-tight font-medium", c.state === "upcoming" ? "text-text-2" : "text-text")}>
              {c.state === "done" ? <span className="sr-only">Done: </span> : null}
              {c.label}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function HubSkeleton() {
  return (
    <div aria-busy className="flex flex-col gap-4">
      <Skeleton className="h-11 w-48" />
      <Skeleton className="h-4 w-56" />
      <Skeleton className="mt-2 h-80 w-full rounded-card" />
      <Skeleton className="h-13 w-full" />
    </div>
  );
}
