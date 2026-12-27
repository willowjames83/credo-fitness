"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, LayoutList, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet } from "@/components/ui/sheet";
import { Screen } from "@/components/app/screen";
import { PhotoHeader } from "@/components/exercises/movement-photo";
import { useUserData } from "@/data/hooks";
import { useNow } from "@/lib/app-hooks";
import {
  buildWorkout,
  getExercise,
  nextSession,
  regionRecovery,
  weekSessionsPlan,
  weekVolumeSummary,
  type UserData,
  type Workout,
} from "@/domain";
import { elapsedSeconds } from "@/domain/engine/logging";
import { formatClock } from "@/domain/engine/rest-timer";
import { activeWorkoutOf, SESSION_PATH } from "@/components/workout/session-store";
import { muscleLabel } from "@/components/exercises/labels";
import { exerciseHref, upcomingSessions, type UpcomingSession } from "@/lib/session-plan";
import { SessionPreviewSheet } from "./session-preview-sheet";
import { ChangeSessionSheet } from "./change-session-sheet";
import { RecoverySummary } from "./recovery-summary";
import { SessionExercises } from "./session-exercises";
import { WeekStrip } from "./week-strip";
import { ThisWeekVolume } from "@/components/volume/week-volume";
import { BlockNote } from "@/components/workout/block-note";
import { BlockSheet } from "@/components/workout/block-strip";
import { blockLine, setsNumber } from "@/lib/programming";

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
  const week = useMemo(() => weekSessionsPlan(data, minute), [data, minute]);
  const upcoming = useMemo(() => (next ? upcomingSessions(data, next, week, minute) : []), [data, next, week, minute]);
  const recovery = useMemo(
    () => regionRecovery(data.workouts.filter((w) => w.status === "completed"), minute, { custom: data.customExercises }),
    [data.workouts, data.customExercises, minute],
  );

  return (
    <Screen>
      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-10">
        <div className="flex min-w-0 flex-col gap-8">
          {active ? <ResumeCard workout={active} now={t} /> : null}
          {next && upcoming[0] ? <NextSessionCard data={data} next={next} session={upcoming[0]} hasActive={!!active} /> : <NoPlan data={data} hasActive={!!active} />}
          {next ? <WeekStrip week={week} upcoming={upcoming} workouts={data.workouts} custom={data.customExercises} hideNext from="/app/train" className="min-w-0" /> : null}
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
  session,
  hasActive,
}: {
  data: UserData;
  next: NonNullable<ReturnType<typeof nextSession>>;
  /** The next session as Start builds it. */
  session: UpcomingSession;
  hasActive: boolean;
}) {
  const router = useRouter();
  const [preview, setPreview] = useState<Workout | null>(null);
  const [changing, setChanging] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const { workout: planned, minutes, structure, lead } = session;
  const requested = data.preferences?.sessionMinutes ?? null;
  const block = next.deload ? blockLine(next.deload) : null;
  const welcome = !!next.layoff && next.layoff.tier !== "none" && next.layoff.firstWeek;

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
      {lead ? (
        <PhotoHeader
          photo={lead.photo}
          link={{ href: exerciseHref(lead.exerciseId, "/app/train"), label: getExercise(lead.exerciseId, data.customExercises)?.name ?? lead.exerciseId }}
          className="-mx-gutter h-88 sm:mx-0 sm:rounded-card"
        >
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

      <SessionExercises workout={planned} data={data} from="/app/train" className="mt-3" />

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
