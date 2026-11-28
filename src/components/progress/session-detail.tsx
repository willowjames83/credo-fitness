"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CalendarX2, Trash2, Trophy } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { ZoneBar } from "@/components/charts/zone-bar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ShareButton } from "@/components/share";
import { IconButton } from "@/components/ui/icon-button";
import { NumberField } from "@/components/ui/number-field";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeader } from "@/components/ui/section-header";
import { Sheet } from "@/components/ui/sheet";
import { Stat } from "@/components/ui/stat";
import { toast } from "@/components/ui/toast";
import { useUserData } from "@/data/hooks";
import { put, remove, update } from "@/data/repo";
import {
  ageFrom,
  displayMassValue,
  formatDistance,
  formatMass,
  formatPace,
  fromDisplayMass,
  getExercise,
  maxHeartRate,
  prsForWorkout,
  sessionOutcome,
  toDisplayMass,
  zoneSecondsFor,
  type CollectionName,
  type ExerciseDefinition,
  type Workout,
  type WorkoutSet,
} from "@/domain";
import { useNow, useUnits } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { SessionVolumeCard } from "@/components/volume/session-volume";
import { fmtDayShort, fmtMinutes, fmtNumber, fmtTime } from "./format";
import { recordText, setText as setLine, summaryHeadline } from "@/components/workout/format";
import { findSession, type SessionItem } from "./sessions";

export function SessionDetail() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const { data } = useUserData();
  const item = useMemo(() => findSession(data, id), [data, id]);
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);

  async function del(s: SessionItem) {
    setDeleting(true);
    const collection: CollectionName =
      s.kind === "strength"
        ? "workouts"
        : s.kind === "cardio"
          ? "cardioSessions"
          : "mobilitySessions";
    const record = s.record;
    await remove(collection, s.id);
    router.replace("/app/progress/history");
    toast({
      title: `Deleted ${s.title}`,
      timeout: 8000,
      action: {
        label: "Undo",
        onClick: () => {
          void put(collection, { ...record, deletedAt: null } as never);
        },
      },
    });
  }

  if (!item) {
    if (deleting) return null;
    return (
      <Screen>
        <PageHeader title="Session" back="/app/progress/history" size="md" />
        <EmptyState
          icon={<CalendarX2 />}
          title="Session not found"
          body="It may have been deleted, or it hasn't synced to this device yet."
          action={
            <Button variant="secondary" href="/app/progress/history">
              All sessions
            </Button>
          }
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <PageHeader
        title={item.title}
        eyebrow={`${fmtDayShort(item.at)} · ${fmtTime(item.at)}`}
        back="/app/progress/history"
        size="md"
        actions={
          <>
            {item.kind === "strength" ? (
              <ShareButton
                target={{ kind: "workout", workout: item.record }}
                label="Share workout"
              />
            ) : null}
            <IconButton
              label="Delete session"
              icon={<Trash2 />}
              onClick={() => del(item)}
              disabled={deleting}
            />
          </>
        }
      />
      {item.kind === "strength" ? <StrengthDetail workout={item.record} item={item} /> : null}
      {item.kind === "cardio" ? <CardioDetail item={item} /> : null}
      {item.kind === "mobility" ? <MobilityDetail item={item} /> : null}
    </Screen>
  );
}

function StatRow({ children }: { children: React.ReactNode }) {
  return <div className="mb-10 grid grid-cols-3 gap-4 border-y border-border py-5">{children}</div>;
}

function StrengthDetail({
  workout,
  item,
}: {
  workout: Workout;
  item: Extract<SessionItem, { kind: "strength" }>;
}) {
  const { data } = useUserData();
  const units = useUnits();
  const prs = useMemo(
    () => prsForWorkout(data.workouts, workout.id, data.benchmarkResults, data.customExercises),
    [data.workouts, data.benchmarkResults, data.customExercises, workout.id],
  );
  const [editing, setEditing] = useState<{ exerciseIndex: number; setId: string } | null>(null);
  const vol = toDisplayMass(item.volumeKg, units.mass);
  const outcome = useMemo(() => sessionOutcome(data, workout.id), [data, workout.id]);

  return (
    <>
      <StatRow>
        <Stat
          size="sm"
          label="Time"
          value={item.durationS ? Math.round(item.durationS / 60) : null}
          unit="min"
        />
        <Stat
          size="sm"
          label="Volume"
          value={item.volumeKg > 0 ? fmtNumber(Math.round(vol)) : null}
          unit={units.mass}
        />
        <Stat size="sm" label="Sets" value={item.sets} />
      </StatRow>
      {outcome ? (
        <p className="-mt-6 mb-10 text-15 text-text-2" data-testid="session-verdict">
          {summaryHeadline(outcome)}
        </p>
      ) : null}

      {prs.length > 0 ? (
        <section aria-labelledby="prs" className="mb-10">
          <SectionHeader title={<span id="prs">Personal records</span>} />
          <ul className="flex flex-col gap-2">
            {prs.map((pr) => (
              <li
                key={pr.exerciseId}
                className="flex items-center gap-3 rounded-card bg-ember-tint px-4 py-3"
              >
                <Trophy aria-hidden className="size-5 shrink-0 text-ember-ink" />
                <span className="min-w-0 flex-1 text-15 text-text">
                  {getExercise(pr.exerciseId, data.customExercises)?.name}
                  <span className="block text-13 text-text-2">
                    {setLine(pr.set, getExercise(pr.exerciseId, data.customExercises)?.tracking, units.mass, { withUnit: true })}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-mono text-15 text-text">
                    {recordText(pr, units.mass).value}
                  </span>
                  <span className="block text-13 text-text-2">{recordText(pr, units.mass).label}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mb-10">
        <SessionVolumeCard workout={workout} custom={data.customExercises} unit={units.mass} />
      </div>

      <section aria-labelledby="exercises">
        <SectionHeader
          title={<span id="exercises">Exercises</span>}
          description="Tap a set to fix it."
        />
        <div className="flex flex-col gap-3">
          {workout.exercises.map((e, ei) => {
            const def = getExercise(e.exerciseId, data.customExercises);
            const shown = e.sets.filter((s) => s.completedAt);
            const missed = e.sets.filter((s) => s.kind === "working" && !s.completedAt).length;
            let n = 0;
            return (
              <article key={e.id} className="rounded-card border border-border bg-surface">
                <header className="flex items-baseline justify-between gap-3 px-4 pt-4 pb-2">
                  <Link
                    href={`/app/train/exercises/${e.exerciseId}`}
                    className="text-15 font-semibold text-text hover:underline"
                  >
                    {def?.name ?? e.exerciseId}
                  </Link>
                  <span className="shrink-0 font-mono text-13 text-text-3">
                    {e.target.sets} ×{" "}
                    {e.target.repMin === e.target.repMax
                      ? e.target.repMin
                      : `${e.target.repMin}–${e.target.repMax}`}
                  </span>
                </header>
                {e.skipped ? <p className="px-4 pb-4 text-13 text-text-3">Skipped</p> : null}
                <ol>
                  {shown.map((s) => {
                    const label = s.kind === "warmup" ? "W" : String(++n);
                    return (
                      <li key={s.id} className="border-t border-border">
                        <button
                          type="button"
                          onClick={() => setEditing({ exerciseIndex: ei, setId: s.id })}
                          className="flex min-h-12 w-full items-center gap-4 px-4 text-left transition-colors hover:bg-surface-2/60 active:bg-surface-2"
                          aria-label={`Edit set ${label} of ${def?.name ?? "exercise"}: ${setText(s, def, units.mass)}`}
                        >
                          <span
                            className={cn(
                              "w-5 font-mono text-13",
                              s.kind === "warmup" ? "text-text-3" : "text-text-2",
                            )}
                          >
                            {label}
                          </span>
                          <span
                            className={cn(
                              "flex-1 font-mono text-15",
                              s.kind === "warmup" ? "text-text-3" : "text-text",
                            )}
                          >
                            {setText(s, def, units.mass)}
                          </span>
                          {s.rir != null ? (
                            <span className="font-mono text-13 text-text-3">{s.rir} in reserve</span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ol>
                {missed > 0 || e.rir != null || e.notes ? (
                  <p className="border-t border-border px-4 py-3 text-13 text-text-2">
                    {[
                      missed > 0 ? `${missed} set${missed === 1 ? "" : "s"} not completed` : null,
                      e.rir != null ? `Effort: ${e.rir >= 3 ? "3+" : e.rir} reps in reserve` : null,
                      e.notes || null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      </section>

      {workout.notes ? (
        <section aria-labelledby="notes" className="mt-10">
          <SectionHeader title={<span id="notes">Notes</span>} />
          <p className="text-15 whitespace-pre-line text-text">{workout.notes}</p>
        </section>
      ) : null}

      <EditSetSheet workout={workout} target={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function setText(s: WorkoutSet, def: ExerciseDefinition | undefined, unit: "lb" | "kg"): string {
  const load =
    s.massKg > 0
      ? formatMass(s.massKg, unit)
      : def?.tracking === "bodyweight_reps" || def?.tracking === "duration"
        ? "Bodyweight"
        : formatMass(0, unit);
  if (def?.tracking === "duration")
    return s.massKg > 0 ? `${load} · ${s.durationS ?? 0} s` : `${s.durationS ?? 0} s`;
  if (def?.tracking === "carry")
    return `${load}${def.perSide ? " / hand" : ""} · ${s.distanceM ?? 0} m`;
  const perSide = def?.perSide && s.massKg > 0 ? " / hand" : "";
  return `${load}${perSide} × ${s.reps ?? 0}`;
}

function EditSetSheet({
  workout,
  target,
  onClose,
}: {
  workout: Workout;
  target: { exerciseIndex: number; setId: string } | null;
  onClose: () => void;
}) {
  const { data } = useUserData();
  const exercise = target ? workout.exercises[target.exerciseIndex] : undefined;
  const set = exercise?.sets.find((s) => s.id === target?.setId);
  const def = exercise ? getExercise(exercise.exerciseId, data.customExercises) : undefined;
  return (
    <Sheet
      open={!!set}
      onOpenChange={(o) => !o && onClose()}
      title={def ? `Edit ${def.name}` : "Edit set"}
    >
      {set && exercise ? (
        <EditSetForm
          key={set.id}
          workout={workout}
          exerciseId={exercise.id}
          set={set}
          def={def}
          onDone={onClose}
        />
      ) : null}
    </Sheet>
  );
}

function EditSetForm({
  workout,
  exerciseId,
  set,
  def,
  onDone,
}: {
  workout: Workout;
  exerciseId: string;
  set: WorkoutSet;
  def: ExerciseDefinition | undefined;
  onDone: () => void;
}) {
  const units = useUnits();
  const [weight, setWeight] = useState<number | null>(displayMassValue(set.massKg, units.mass));
  const [reps, setReps] = useState<number | null>(set.reps ?? null);
  const [seconds, setSeconds] = useState<number | null>(set.durationS ?? null);
  const [distance, setDistance] = useState<number | null>(set.distanceM ?? null);
  const [saving, setSaving] = useState(false);
  const tracking = def?.tracking ?? "weight_reps";

  async function save() {
    setSaving(true);
    const patch: Partial<WorkoutSet> = {
      massKg: weight != null && weight > 0 ? fromDisplayMass(weight, units.mass) : 0,
    };
    if (tracking === "duration") patch.durationS = seconds ?? 0;
    else if (tracking === "carry") patch.distanceM = distance ?? 0;
    else patch.reps = reps ?? 0;
    await update("workouts", workout.id, (w) => ({
      exercises: w.exercises.map((e) =>
        e.id !== exerciseId
          ? e
          : { ...e, sets: e.sets.map((s) => (s.id === set.id ? { ...s, ...patch } : s)) },
      ),
    }));
    setSaving(false);
    toast({ title: "Set updated", type: "success" });
    onDone();
  }

  return (
    <div className="flex flex-col gap-5 pb-2">
      <div className="grid grid-cols-2 gap-3">
        <NumberField
          label={
            tracking === "bodyweight_reps" || tracking === "duration"
              ? "Added weight"
              : def?.perSide
                ? "Weight per hand"
                : "Weight"
          }
          value={weight}
          onValueChange={setWeight}
          min={0}
          max={2000}
          maxDecimals={2}
          unit={units.mass}
        />
        {tracking === "duration" ? (
          <NumberField
            label="Time"
            value={seconds}
            onValueChange={setSeconds}
            min={0}
            max={3600}
            integer
            unit="s"
          />
        ) : tracking === "carry" ? (
          <NumberField
            label="Distance"
            value={distance}
            onValueChange={setDistance}
            min={0}
            max={2000}
            integer
            unit="m"
          />
        ) : (
          <NumberField
            label="Reps"
            value={reps}
            onValueChange={setReps}
            min={0}
            max={200}
            integer
          />
        )}
      </div>
      <p className="text-13 text-text-2">
        Records, estimated 1RMs and scores recalculate from the corrected set.
      </p>
      <Button variant="primary" size="lg" block loading={saving} onClick={save}>
        Save set
      </Button>
    </div>
  );
}

function CardioDetail({ item }: { item: Extract<SessionItem, { kind: "cardio" }> }) {
  const { data } = useUserData();
  const units = useUnits();
  const now = useNow();
  const c = item.record;
  const age = data.profile ? ageFrom(data.profile.birthYear, now) : 40;
  const zones = zoneSecondsFor(c, { maxHr: maxHeartRate(age, data.preferences?.maxHrOverride) });
  const pace = c.distanceM ? formatPace(c.durationS, c.distanceM, units.distance) : null;
  return (
    <>
      <StatRow>
        <Stat size="sm" label="Time" value={Math.round(c.durationS / 60)} unit="min" />
        <Stat
          size="sm"
          label="Distance"
          value={c.distanceM ? formatDistance(c.distanceM, units.distance).split(" ")[0]! : null}
          unit={units.distance}
        />
        <Stat size="sm" label="Avg HR" value={c.avgHr ?? null} unit="bpm" />
      </StatRow>
      <section aria-labelledby="zones" className="mb-10">
        <SectionHeader
          title={<span id="zones">Heart-rate zones</span>}
          description={
            zones.source === "recorded"
              ? "Recorded"
              : zones.source === "heart_rate"
                ? "Estimated from average heart rate"
                : "Estimated from the session type"
          }
        />
        <div className="rounded-card border border-border bg-surface p-4">
          <ZoneBar seconds={zones.seconds} />
        </div>
      </section>
      <dl className="divide-y divide-border rounded-card border border-border bg-surface text-15">
        {[
          ["Activity", item.title],
          pace ? ["Pace", pace] : null,
          c.maxHr ? ["Max HR", `${c.maxHr} bpm`] : null,
          c.avgWatts ? ["Average power", `${c.avgWatts} W`] : null,
          c.rpe ? ["Effort", `${c.rpe} / 10`] : null,
          c.notes ? ["Notes", c.notes] : null,
        ]
          .filter((r): r is [string, string] => r != null)
          .map(([k, v]) => (
            <div key={k} className="flex min-h-12 items-center justify-between gap-4 px-4 py-2">
              <dt className="text-text-2">{k}</dt>
              <dd className="text-right text-text">{v}</dd>
            </div>
          ))}
      </dl>
    </>
  );
}

function MobilityDetail({ item }: { item: Extract<SessionItem, { kind: "mobility" }> }) {
  const m = item.record;
  return (
    <>
      <StatRow>
        <Stat size="sm" label="Time" value={Math.round(m.durationS / 60)} unit="min" />
        <Stat size="sm" label="Drills" value={m.drillIds.length || null} />
        <Stat
          size="sm"
          label="Type"
          value={m.kind === "foam_roll" ? "Roll" : m.kind.charAt(0).toUpperCase() + m.kind.slice(1)}
        />
      </StatRow>
      <p className="text-15 text-text-2">
        {fmtMinutes(m.durationS)} of {item.title.toLowerCase()}. Mobility and balance practice count
        toward your stability score.
      </p>
      {m.notes ? <p className="mt-4 text-15 whitespace-pre-line text-text">{m.notes}</p> : null}
    </>
  );
}
