"use client";

import { useFreshNow } from "@/components/cardio/player-hooks";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, Check, ChevronRight, Footprints, Play, Timer, Trash2 } from "lucide-react";
import { Screen } from "@/components/app/screen";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  SectionHeader,
  SegmentedControl,
  Sheet,
  Skeleton,
  toast,
} from "@/components/ui";
import { PercentileBar } from "@/components/charts";
import { createLocalStore } from "@/components/cardio/local-store";
import { formatClock, useTicker } from "@/components/cardio/player-hooks";
import { formatMinutes, shortDate } from "@/components/cardio/format";
import { useHydrated, useOpenKey } from "@/components/cardio/use-open-key";
import { useUserData } from "@/data/hooks";
import { computeScores } from "@/domain/scoring/credo";
import { put, remove } from "@/data/repo";
import { getBenchmark } from "@/domain/catalog/benchmarks";
import { DRILL_BY_ID, ROUTINES, type MobilityRoutine } from "@/domain/catalog/mobility";
import { nextSession } from "@/domain/engine/session";
import { benchmarkPercentile } from "@/domain/scoring/norms";
import { currentBodyMassKg } from "@/domain/selectors/current";
import { buildSteps, totalDurationS } from "@/domain/stability/player";
import { stabilityWeek, warmupInputFor } from "@/domain/stability/session-warmup";
import { generateWarmup } from "@/domain/stability/warmup";
import type { BenchmarkId, MobilitySession } from "@/domain/types";
import { ageFrom, dayKey } from "@/domain/units";

import { cn } from "@/lib/cn";
import { KIND_LABEL, PLAYER_PATH, doseText, playerStore, startRoutine } from "./player-state";
import { ProGate } from "@/components/billing/pro-gate";
import { useCan } from "@/components/billing/use-entitlement";

const LENGTHS = [
  { value: "4", label: "Short" },
  { value: "6", label: "Standard" },
  { value: "10", label: "Thorough" },
];
const warmupLength = createLocalStore<number>(
  "credo.warmup.minutes",
  (v): v is number => v === 4 || v === 6 || v === 10,
);

/** Train · Stability: today's warm-up, score, routines, markers and recent practice. */
export function StabilityHub() {
  const { loading } = useUserData();
  const hydrated = useHydrated();
  if (loading || !hydrated) {
    return (
      <Screen>
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading stability">
          <Skeleton className="h-96 w-full rounded-card" />
          <Skeleton className="h-40 w-full rounded-card" />
        </div>
      </Screen>
    );
  }
  return <StabilityHubContent />;
}

function StabilityHubContent() {
  const { data } = useUserData();
  const now = useFreshNow();
  const router = useRouter();
  const [routine, setRoutine] = useState<MobilityRoutine | null>(null);
  const [routineOpen, setRoutineOpen] = useState(false);

  const play = (r: MobilityRoutine, source: "warmup" | "routine") => {
    startRoutine(r, source);
    router.push(PLAYER_PATH);
  };

  return (
    <Screen>
      <div className="flex flex-col gap-8">
        <ResumeBanner />
        <ProGate
          feature="generated_warmups"
          title="A warm-up built for today"
          description="Pro builds a warm-up from the movements in your next session. The routines below are free."
        >
          <WarmupCard now={now} onPlay={(r) => play(r, "warmup")} />
        </ProGate>
        <ProGate
          feature="pillar_scores"
          title="Your stability score"
          description="See how warm-ups, core, single-leg work and mobility add up. Every session you log still counts."
          minHeight={260}
        >
          <ScoreCard now={now} />
        </ProGate>

        <section aria-labelledby="routines">
          <SectionHeader
            title={<span id="routines">Routines</span>}
            action={
              <Button
                variant="ghost"
                size="sm"
                href="/app/train/stability/drills"
                leadingIcon={<BookOpen />}
              >
                Drill library
              </Button>
            }
          />
          <ul className="grid gap-2 sm:grid-cols-2">
            {ROUTINES.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => {
                    setRoutine(r);
                    setRoutineOpen(true);
                  }}
                  className="flex h-full w-full flex-col gap-2 rounded-card border border-border bg-surface p-4 text-left transition-colors duration-150 hover:border-border-strong/50 active:bg-surface-2"
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="label-caps text-stability-ink">{KIND_LABEL[r.kind]}</span>
                    <span className="font-mono text-13 text-text-2">
                      {Math.max(1, Math.round(totalDurationS(buildSteps(r)) / 60))} min
                    </span>
                  </span>
                  <span className="font-display text-30 leading-tight">{r.name}</span>
                  <span className="line-clamp-2 text-13 text-text-2">{r.summary}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <MarkersCard now={now} />
        <RecentStability sessions={data.mobilitySessions} now={now} />
      </div>
      <RoutineSheet
        routine={routine}
        open={routineOpen}
        onOpenChange={setRoutineOpen}
        onStart={(r) => {
          setRoutineOpen(false);
          play(r, "routine");
        }}
      />
    </Screen>
  );
}

function WarmupCard({ now, onPlay }: { now: number; onPlay: (r: MobilityRoutine) => void }) {
  const { data } = useUserData();
  const minutes = warmupLength.useValue() ?? 6;
  const ref = useRef<HTMLElement>(null);
  const [highlight, setHighlight] = useState(false);
  const next = nextSession(data, now);
  const day = next?.day ?? null;
  const routine = useMemo(() => {
    const input = day
      ? warmupInputFor(day.exercises, data.customExercises)
      : { patterns: [], regions: [] };
    const generated = generateWarmup({ ...input, minutes });
    return {
      ...generated,
      name: day ? `Warm-up for ${day.label}` : "General warm-up",
      focus: generated.name,
    };
  }, [day, data.customExercises, minutes]);
  const totalS = totalDurationS(buildSteps(routine));
  const today = dayKey(now);
  const doneToday = data.mobilitySessions.some(
    (m) => m.kind === "warmup" && dayKey(m.startedAt) === today,
  );

  // ?warmup=next (from Today or the workout screen): bring the warm-up into view.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("warmup") !== "next") return;
    ref.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    const on = window.setTimeout(() => setHighlight(true), 0);
    const off = window.setTimeout(() => setHighlight(false), 1600);
    return () => {
      window.clearTimeout(on);
      window.clearTimeout(off);
    };
  }, []);

  return (
    <section ref={ref} id="warmup" aria-labelledby="warmup-title" className="scroll-mt-24">
      <Card
        padding="lg"
        className={cn(
          "flex flex-col gap-5 transition-shadow duration-500",
          highlight && "ring-2 ring-stability",
        )}
        data-testid="warmup-card"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="label-caps text-text-2">Today&apos;s warm-up</p>
            <h2
              id="warmup-title"
              className="mt-1.5 font-display display-tight text-30 text-balance"
            >
              {next ? `Before ${next.day.label}` : "General warm-up"}
            </h2>
            <p className="mt-1 text-13 text-text-2">
              {next
                ? `${routine.focus.replace(/ warm-up$/, "")}: built from the movements in your next session.`
                : "No session planned, so this prepares squat, hinge, push and pull."}
            </p>
          </div>
          {doneToday ? (
            <Badge tone="stability" className="shrink-0">
              <Check className="size-3.5" aria-hidden /> Done today
            </Badge>
          ) : null}
        </div>

        <SegmentedControl
          label="Warm-up length: short 4, standard 6 or thorough 10 minutes"
          size="sm"
          value={String(minutes)}
          onValueChange={(v) => warmupLength.set(Number(v))}
          options={LENGTHS}
        />

        <ol className="flex flex-col" data-testid="warmup-drills">
          {routine.items.map((item, i) => {
            const drill = DRILL_BY_ID[item.drillId];
            if (!drill) return null;
            return (
              <li
                key={`${item.drillId}-${i}`}
                className="flex min-h-11 items-center gap-3 border-b border-border py-2 last:border-b-0"
              >
                <span className="w-5 font-mono text-13 text-text-3">{i + 1}</span>
                <span className="min-w-0 flex-1 text-15">{drill.name}</span>
                <span className="shrink-0 font-mono text-13 text-text-2">
                  {doseText(item, drill)}
                </span>
              </li>
            );
          })}
        </ol>

        <div className="flex items-center gap-3">
          <Button
            variant="ember"
            size="lg"
            leadingIcon={<Play />}
            onClick={() => onPlay(routine)}
            className="flex-1"
          >
            Start warm-up
          </Button>
          <span className="font-mono text-15 text-text-2">{formatClock(totalS)}</span>
        </div>
      </Card>
    </section>
  );
}

const COMPONENT_HELP: Record<string, string> = {
  warmup: "Strength sessions that started with a warm-up.",
  core: "Core and McGill sets in your workouts.",
  unilateral: "Single-leg and balance sets.",
  mobility: "Mobility, stretching, foam rolling and balance sessions.",
};

function ScoreCard({ now }: { now: number }) {
  const { data } = useUserData();
  const scores = useMemo(() => computeScores(data, now), [data, now]);
  const s = scores?.pillars.stability;
  const week = stabilityWeek(data.mobilitySessions, now);
  return (
    <Card padding="lg" className="flex flex-col gap-5" data-testid="stability-score">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="label-caps text-text-2">Stability score</h2>
          <p className="mt-2 flex items-baseline gap-3">
            <span
              className={cn(
                "font-mono text-72 leading-none font-medium tracking-[-0.04em]",
                s?.score == null && "text-text-3",
              )}
            >
              {s?.score ?? "—"}
            </span>
            <span className="text-17 text-stability-ink">{s?.label}</span>
          </p>
        </div>
        <Button variant="ghost" size="sm" href="/app/progress/stability">
          Details
        </Button>
      </div>
      {s && s.components.length > 0 ? (
        <ul className="flex flex-col gap-4">
          {s.components.map((c) => (
            <li key={c.key} className="flex flex-col gap-1.5">
              <span className="flex items-baseline justify-between gap-3">
                <span className="text-15 font-medium">
                  {c.label}{" "}
                  <span className="font-normal text-text-3">· {Math.round(c.weight * 100)}%</span>
                </span>
                <span className="font-mono text-15">{c.score}</span>
              </span>
              <span className="h-1.5 overflow-hidden rounded-full bg-stability-track" aria-hidden>
                <span
                  className="block h-full rounded-full bg-stability"
                  style={{ width: `${c.score}%` }}
                />
              </span>
              <span className="text-13 text-text-2">
                {COMPONENT_HELP[c.key]}{" "}
                {c.detail ? <span className="text-text-3">{c.detail}.</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-15 text-text-2">
          Built from warm-ups, core work, single-leg work and mobility practice. Do a warm-up or a
          routine to get a score.
        </p>
      )}
      <dl className="grid grid-cols-3 gap-3 border-t border-border pt-4">
        {[
          ["Sessions", week.sessions, "this week"],
          ["Minutes", week.minutes, "this week"],
          ["McGill days", week.mcgillDays, "this week"],
        ].map(([label, value]) => (
          <div key={label as string} className="flex flex-col gap-1">
            <dt className="label-caps text-text-2">{label}</dt>
            <dd className="font-mono text-22 font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

const MARKERS: BenchmarkId[] = ["single_leg_balance", "dead_hang", "wall_sit", "plank"];

function MarkersCard({ now }: { now: number }) {
  const { data } = useUserData();
  const [stopwatch, setStopwatch] = useState(false);
  const profile = data.profile;
  // Free shows each result; percentiles come with the Credo Ten in Pro.
  const percentiles = useCan("credo_ten");
  const who = profile && percentiles
    ? {
        sex: profile.sex,
        age: ageFrom(profile.birthYear, now),
        bodyMassKg: currentBodyMassKg(data, now),
      }
    : null;
  return (
    <section aria-labelledby="markers">
      <SectionHeader
        title={<span id="markers">Tests and markers</span>}
        action={
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<Timer />}
            onClick={() => setStopwatch(true)}
          >
            Stopwatch
          </Button>
        }
      />
      <ul
        className="overflow-hidden rounded-card border border-border bg-surface"
        data-testid="markers"
      >
        {MARKERS.map((id) => {
          const def = getBenchmark(id);
          const latest = data.benchmarkResults
            .filter((r) => r.benchmarkId === id && r.testedAt <= now)
            .sort((a, b) => b.testedAt - a.testedAt)[0];
          const pct = latest && who ? benchmarkPercentile(id, latest.value, who) : null;
          return (
            <li key={id} className="border-b border-border last:border-b-0">
              <Link
                href={`/app/progress/credo-ten?log=${id}`}
                className="flex min-h-16 items-center gap-4 px-4 py-3 transition-colors hover:bg-surface-2/60 active:bg-surface-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-15 font-medium">{def.name}</span>
                  {latest ? (
                    <span className="mt-2 block">
                      {pct !== null ? (
                        <PercentileBar
                          value={Math.round(pct)}
                          tone="stability"
                          label={`${def.name} percentile`}
                          showScale={false}
                        />
                      ) : null}
                    </span>
                  ) : (
                    <span className="block text-13 text-text-2">Not tested yet</span>
                  )}
                </span>
                <span className="flex shrink-0 flex-col items-end">
                  {latest ? (
                    <>
                      <span className="font-mono text-22 font-medium">
                        {formatClock(latest.value)}
                      </span>
                      <span className="text-11 text-text-2">
                        {pct !== null
                          ? `${Math.round(pct)}th pct`
                          : shortDate(latest.testedAt, now)}
                      </span>
                    </>
                  ) : (
                    <span className="text-13 font-medium text-stability-ink">Log</span>
                  )}
                </span>
                <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" />
              </Link>
            </li>
          );
        })}
      </ul>
      <StopwatchSheet open={stopwatch} onOpenChange={setStopwatch} />
    </section>
  );
}

function StopwatchSheet(props: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return <Stopwatch key={useOpenKey(props.open)} {...props} />;
}

function Stopwatch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [stoppedS, setStoppedS] = useState<number | null>(null);
  const now = useTicker(startedAt !== null && stoppedS === null, 100);
  const elapsed = stoppedS ?? (startedAt !== null ? Math.max(0, (now - startedAt) / 1000) : 0);
  const running = startedAt !== null && stoppedS === null;
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Stopwatch"
      description="Time a balance hold, dead hang, wall sit or plank, then log it."
    >
      <div className="flex flex-col items-center gap-6 py-4">
        <span role="timer" className="font-mono text-72 font-medium tabular-nums tracking-tight">
          {formatClock(elapsed)}
          <span className="text-30 text-text-2">.{Math.floor((elapsed % 1) * 10)}</span>
        </span>
        <div className="grid w-full grid-cols-2 gap-2">
          <Button
            variant={running ? "primary" : "ember"}
            size="lg"
            className="h-15"
            onClick={() => {
              if (running) setStoppedS(elapsed);
              else {
                setStartedAt(Date.now() - (stoppedS ?? 0) * 1000);
                setStoppedS(null);
              }
            }}
          >
            {running ? "Stop" : stoppedS ? "Continue" : "Start"}
          </Button>
          <Button
            variant="secondary"
            size="lg"
            className="h-15"
            disabled={running || startedAt === null}
            onClick={() => {
              setStartedAt(null);
              setStoppedS(null);
            }}
          >
            Reset
          </Button>
        </div>
        {stoppedS !== null && stoppedS >= 1 ? (
          <div className="flex w-full flex-col gap-2">
            <span className="label-caps text-text-2">Log {Math.round(stoppedS)} s as</span>
            <div className="grid grid-cols-2 gap-2">
              {MARKERS.map((id) => (
                <Button
                  key={id}
                  variant="secondary"
                  href={`/app/progress/credo-ten?log=${id}&value=${Math.round(stoppedS)}`}
                >
                  {getBenchmark(id).name}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

function RoutineSheet({
  routine,
  open,
  onOpenChange,
  onStart,
}: {
  routine: MobilityRoutine | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onStart: (r: MobilityRoutine) => void;
}) {
  if (!routine) return null;
  const totalS = totalDurationS(buildSteps(routine));
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={routine.name}
      description={routine.summary}
      footer={
        <Button
          variant="ember"
          size="lg"
          leadingIcon={<Play />}
          onClick={() => onStart(routine)}
          className="md:h-11 md:text-15"
        >
          Start · {formatClock(totalS)}
        </Button>
      }
    >
      <ol className="flex flex-col" data-testid="routine-drills">
        {routine.items.map((item, i) => {
          const drill = DRILL_BY_ID[item.drillId];
          if (!drill) return null;
          return (
            <li key={i} className="flex gap-3 border-b border-border py-3 last:border-b-0">
              <span className="w-5 pt-0.5 font-mono text-13 text-text-3">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-15 font-medium">{drill.name}</span>
                  <span className="shrink-0 font-mono text-13 text-text-2">
                    {doseText(item, drill)}
                  </span>
                </span>
                <span className="mt-0.5 block text-13 text-text-2">{drill.cues[0]}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </Sheet>
  );
}

function RecentStability({ sessions, now }: { sessions: MobilitySession[]; now: number }) {
  const sorted = [...sessions].sort((a, b) => b.startedAt - a.startedAt).slice(0, 8);
  const del = async (s: MobilitySession) => {
    await remove("mobilitySessions", s.id);
    toast({
      title: "Session deleted",
      action: {
        label: "Undo",
        onClick: () => void put("mobilitySessions", { ...s, deletedAt: null }),
      },
    });
  };
  return (
    <section aria-labelledby="recent-stability">
      <SectionHeader
        title={<span id="recent-stability">Recent sessions</span>}
        action={
          sorted.length > 0 ? (
            <Button variant="ghost" size="sm" href="/app/progress/history">
              History
            </Button>
          ) : null
        }
      />
      {sorted.length === 0 ? (
        <EmptyState
          icon={<Footprints />}
          title="No practice yet"
          body="Do today's warm-up or a short routine. Ten minutes a few times a week is plenty."
        />
      ) : (
        <ul
          className="overflow-hidden rounded-card border border-border bg-surface"
          data-testid="recent-stability"
        >
          {sorted.map((s) => (
            <li
              key={s.id}
              className="flex min-h-16 items-center gap-3 border-b border-border py-2 pr-2 pl-4 last:border-b-0"
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-15 font-medium">
                    {s.routineName ?? KIND_LABEL[s.kind]}
                  </span>
                  {s.workoutId ? <Badge tone="stability">Before workout</Badge> : null}
                </span>
                <span className="block text-13 text-text-2">
                  {KIND_LABEL[s.kind]} · {shortDate(s.startedAt, now)} ·{" "}
                  <span className="font-mono">{formatMinutes(s.durationS)}</span>
                </span>
              </span>
              <IconButton
                label={`Delete ${s.routineName ?? "session"}`}
                icon={<Trash2 />}
                onClick={() => void del(s)}
                className="text-text-2"
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ResumeBanner() {
  const state = playerStore.useValue();
  if (!state) return null;
  const done = state.run.finishedAt !== null;
  return (
    <Link
      href={PLAYER_PATH}
      className="flex min-h-16 items-center gap-3 rounded-card border border-stability/40 bg-stability-tint px-4 py-3 transition-transform active:scale-[0.99]"
      data-testid="stability-resume"
    >
      <span aria-hidden className="size-2.5 rounded-full bg-stability" />
      <span className="min-w-0 flex-1">
        <span className="block text-15 font-semibold">
          {done ? "Routine finished" : "Routine in progress"}
        </span>
        <span className="block truncate text-13 text-text-2">{state.routine.name}</span>
      </span>
      <Badge tone="stability">{done ? "Open" : "Resume"}</Badge>
    </Link>
  );
}
