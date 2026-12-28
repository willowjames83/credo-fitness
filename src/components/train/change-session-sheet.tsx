"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Sheet, useSheetLeave } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Chip, ChipGroup } from "@/components/ui/chip";
import { newId, now } from "@/data/repo";
import { useUnits } from "@/lib/app-hooks";
import {
  DEFAULT_METCON_RUN,
  EQUIPMENT_PRESETS,
  SESSION_MIN_MINUTES,
  TODAY_MINUTES,
  ageFrom,
  buildWorkout,
  estimateSessionMinutes,
  favoriteIds,
  fitWorkoutToTime,
  getExercise,
  isLive,
  oneOffLengths,
  SESSION_FOCI,
  type GymProfile,
  type MetconRun,
  type NextSession,
  type SessionFocus,
  type SessionLength,
  type UserData,
  type Workout,
} from "@/domain";
import { emptyWorkout, supersetLabels } from "@/domain/engine/logging";
import { SessionDateFields, sessionWindowOf, useSessionDate } from "@/components/workout/session-date-fields";
import { beginWorkout, SESSION_PATH } from "@/components/workout/session-store";
import { METCON_RUN_CHOICES, prescriptionLine } from "@/lib/programming";

/**
 * "Change session": the session you actually have today, in one sheet with good defaults.
 *
 * - Session: one of the plan's days (the next one preselected), or something else — Auto (what
 *   this week is short on and recovery allows), full body, upper, lower, push, pull, or a metcon
 *   (rounds of race stations, with the run between them picked here).
 * - Time: the full session, or 30–90 minutes (a plan day is trimmed by role priority).
 * - Where: a gym profile, dumbbells only, or bodyweight (unavailable exercises are swapped).
 *
 * The result is listed live; Start begins it. A plan day keeps the plan's order (the plan carries
 * on after the day performed); a one-off counts toward the week's volume and leaves the next
 * planned day where it was. Empty workout lives here too.
 */
export function ChangeSessionSheet({
  open,
  onOpenChange,
  data,
  next,
  onEdit,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  data: UserData;
  next: NextSession | null;
  /** "Edit first": the caller closes this sheet and opens the session preview with the workout. */
  onEdit: (workout: Workout) => void;
}) {
  // "Log a past workout" is a mode of this sheet; its title says which one is open.
  const [past, setPast] = useState(false);
  if (!open && past) setPast(false);
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) setPast(false);
        onOpenChange(o);
      }}
      title={past ? "Log a past workout" : "Change session"}
    >
      {open ? <ChangeSession data={data} next={next} past={past} setPast={setPast} onClose={() => onOpenChange(false)} onEdit={onEdit} /> : null}
    </Sheet>
  );
}

type Place = { id: string; label: string; gym: GymProfile | null };

const FOCUS_CHIP: Record<SessionFocus, string> = { auto: "Auto", full_body: "Full body", upper: "Upper", lower: "Lower", push: "Push", pull: "Pull", metcon: "Metcon" };

function presetGym(id: "dumbbells_home" | "bodyweight_only" | "full_gym", name: string): GymProfile {
  return { id: `preset:${id}`, createdAt: 0, updatedAt: 0, deletedAt: null, name, location: "home", equipment: [...EQUIPMENT_PRESETS[id]] };
}

/** The lifter's gym profiles, then the presets they do not already match. */
function placesFor(data: UserData): Place[] {
  const gyms = data.gymProfiles.filter(isLive);
  const out: Place[] = gyms.map((g) => ({ id: g.id, label: g.name, gym: g }));
  const same = (eq: readonly string[]) => gyms.some((g) => g.equipment.length === eq.length && eq.every((e) => g.equipment.includes(e as never)));
  if (gyms.length === 0) out.push({ id: "preset:full_gym", label: "Full gym", gym: null });
  if (!same(EQUIPMENT_PRESETS.dumbbells_home)) out.push({ id: "preset:dumbbells_home", label: "Dumbbells only", gym: presetGym("dumbbells_home", "Dumbbells only") });
  if (!same(EQUIPMENT_PRESETS.bodyweight_only)) out.push({ id: "preset:bodyweight_only", label: "Bodyweight", gym: presetGym("bodyweight_only", "Bodyweight") });
  return out;
}

function ChangeSession({
  data,
  next,
  onClose,
  onEdit,
  past,
  setPast,
}: {
  data: UserData;
  next: NextSession | null;
  onClose: () => void;
  onEdit: (w: Workout) => void;
  past: boolean;
  setPast: (f: (p: boolean) => boolean) => void;
}) {
  const router = useRouter();
  // Starting unmounts the sheet before the route changes (see `useSheetLeave`).
  const leave = useSheetLeave();
  const { mass: unit } = useUnits();
  const places = useMemo(() => placesFor(data), [data]);
  const activeGym = data.preferences?.activeGymProfileId;
  const [choice, setChoice] = useState<string>(next ? `day:${next.day.id}` : "focus:auto");
  const [time, setTime] = useState<string>(next ? "full" : String(data.preferences?.sessionMinutes ?? 45));
  const [placeId, setPlaceId] = useState<string>(places.find((p) => p.id === activeGym)?.id ?? places[0]!.id);
  const [runM, setRunM] = useState<MetconRun>(data.preferences?.metconRunM ?? DEFAULT_METCON_RUN);
  const [starting, setStarting] = useState(false);
  // One timestamp per opening (the body mounts on open): the built session is stable while it is open.
  const [opened] = useState(() => now());
  // "Log a past workout": the same choices, built and dated as of an earlier start.
  const [when, setWhen] = useSessionDate({ startedAt: opened - 24 * 60 * 60_000, durationMin: SESSION_MIN_MINUTES });
  const pastStart = past ? sessionWindowOf({ ...when, minutes: SESSION_MIN_MINUTES }, opened).window?.startedAt ?? null : null;
  const pastProblem = past ? sessionWindowOf({ ...when, minutes: SESSION_MIN_MINUTES }, opened).problem : null;
  const at = pastStart ?? opened;

  const place = places.find((p) => p.id === placeId) ?? places[0]!;
  const day = choice.startsWith("day:") && next ? next.program.days.find((d) => `day:${d.id}` === choice) ?? null : null;
  const focus = choice.startsWith("focus:") ? (choice.slice(6) as SessionFocus) : null;

  const usual = String(data.preferences?.sessionMinutes ?? 45);
  // A one-off is built at every length it can fill (the sheet never offers a length the engine
  // cannot build); the chosen length, or the longest fillable one under it, is shown.
  const lengths = useMemo(
    () => (day ? null : oneOffLengths(data, { focus: focus ?? "auto", gym: place.gym, runM, now: at, newId })),
    [data, day, focus, place, runM, at],
  );
  const built = useMemo(() => {
    const age = data.profile?.birthYear != null ? ageFrom(data.profile.birthYear, at) : undefined;
    const presetId = place.gym?.id.startsWith("preset:") ? place.gym.id : null;
    const stamp = (w: Workout): Workout => (presetId ? { ...w, gymProfileId: null } : w);
    if (day && next) {
      const w = buildWorkout(data, { programDay: day, program: next.program, week: next.week, isDeload: next.isDeload, gym: place.gym, now: at, newId });
      const full = estimateSessionMinutes(w.exercises, { custom: data.customExercises, age });
      if (time === "full" || Number(time) >= full) return { workout: stamp(w), minutes: full, reason: null as string | null, oneOff: false, full, length: null as SessionLength | null };
      const fit = fitWorkoutToTime(w, Number(time), { custom: data.customExercises, age, favorites: favoriteIds(data) });
      return { workout: stamp(fit.workout), minutes: fit.minutes, reason: null, oneOff: false, full, length: null };
    }
    const want = Number(time === "full" ? usual : time);
    const opts = lengths ?? [];
    const pick = opts.findLast((l) => l.minutes <= want) ?? opts[0]!;
    const r = pick.session;
    return { workout: stamp(r.workout), minutes: r.minutes, reason: r.reason, oneOff: true, full: null as number | null, length: pick.minutes };
  }, [data, day, next, time, place, at, usual, lengths]);

  // A plan day offers its full length plus the shorter options; a one-off offers the lengths it can fill.
  const times: Array<{ value: string; label: string; name: string }> = [
    ...(day && built.full != null ? [{ value: "full", label: `Full ~${built.full}`, name: `Full session, about ${built.full} minutes` }] : []),
    ...(lengths ? lengths.map((l) => l.minutes) : TODAY_MINUTES.filter((m) => built.full == null || m < built.full)).map((m) => ({ value: String(m), label: String(m), name: `${m} minutes` })),
  ];
  // The chip shown is the length the session was built for.
  const timeValue = built.oneOff ? String(built.length) : time === "full" || !times.some((t) => t.value === time) ? "full" : time;
  const labels = supersetLabels(built.workout.exercises);
  const note = built.oneOff
    ? next
      ? `A one-off: it counts toward this week's volume, and ${next.day.label} stays next.`
      : "It counts toward this week's volume."
    : day && next && day.id !== next.day.id
      ? `Your plan carries on after ${day.label}.`
      : null;

  async function start() {
    if (past && pastStart == null) return;
    setStarting(true);
    const t = now();
    await beginWorkout(() => ({ ...built.workout, startedAt: pastStart ?? t, createdAt: t, updatedAt: t }));
    leave(() => router.push(SESSION_PATH));
  }

  async function startEmpty() {
    if (past && pastStart == null) return;
    if (!past) return leave(() => router.push(`${SESSION_PATH}?start=empty`));
    const t = now();
    await beginWorkout(() => ({ ...emptyWorkout(data, { now: pastStart!, newId }), createdAt: t, updatedAt: t }));
    leave(() => router.push(SESSION_PATH));
  }

  return (
    <div className="flex flex-col gap-5">
      {past ? (
        <fieldset className="flex flex-col gap-2" data-testid="past-when">
          <legend className="mb-2 label-caps text-text-3">When</legend>
          <SessionDateFields value={when} onChange={setWhen} now={opened} problem={pastProblem} showDuration={false} />
        </fieldset>
      ) : null}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 label-caps text-text-3">Session</legend>
        <ChipGroup label="Session" value={choice} onValueChange={(v) => v && setChoice(v)}>
          {next
            ? next.program.days.map((d) => (
                <Chip key={d.id} value={`day:${d.id}`}>
                  {d.label}
                  {d.id === next.day.id ? <span className="font-normal opacity-70">· next</span> : null}
                </Chip>
              ))
            : null}
          {SESSION_FOCI.map((f) => (
            <Chip key={f} value={`focus:${f}`}>
              {/* A race plan has its own metcon days: this one is built fresh. */}
              {f === "metcon" && next?.program.days.some((d) => d.label.startsWith(FOCUS_CHIP.metcon)) ? "New metcon" : FOCUS_CHIP[f]}
            </Chip>
          ))}
        </ChipGroup>
      </fieldset>
      {focus === "metcon" ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 label-caps text-text-3">Run each round</legend>
          <ChipGroup label="Run each round" value={String(runM)} onValueChange={(v) => v && setRunM(Number(v) as MetconRun)}>
            {METCON_RUN_CHOICES.map((c) => (
              <Chip key={c.value} value={String(c.value)}>
                {c.title}
              </Chip>
            ))}
          </ChipGroup>
        </fieldset>
      ) : null}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 label-caps text-text-3">Minutes</legend>
        <ChipGroup label="Time" value={timeValue} onValueChange={(v) => v && setTime(v)}>
          {times.map((t) => (
            <Chip key={t.value} value={t.value} className="min-w-12 justify-center">
              <span aria-hidden>{t.label}</span>
              <span className="sr-only">{t.name}</span>
            </Chip>
          ))}
        </ChipGroup>
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 label-caps text-text-3">Where</legend>
        <ChipGroup label="Where" value={place.id} onValueChange={(v) => v && setPlaceId(v)}>
          {places.map((p) => (
            <Chip key={p.id} value={p.id}>
              {p.label}
            </Chip>
          ))}
        </ChipGroup>
      </fieldset>

      <section aria-label="Your session" aria-live="polite" className="flex flex-col gap-2">
        <p className="text-15 text-text">
          <span className="font-medium" data-testid="change-session-name">
            {built.workout.name}
          </span>
          <span className="font-mono text-13 text-text-2" data-testid="change-session-minutes">
            {" "}
            · ~{built.minutes} min · {built.workout.exercises.length} exercises
          </span>
        </p>
        {built.reason ? <p className="text-13 text-text-2" data-testid="change-session-reason">{built.reason}</p> : null}
        <ol className="overflow-hidden rounded-card border border-border [&>*+*]:border-t [&>*+*]:border-border">
          {built.workout.exercises.map((e, i) => {
            const def = getExercise(e.exerciseId, data.customExercises);
            return (
              <li key={e.id} className="flex gap-3 px-3 py-2">
                <span className="w-6 shrink-0 font-mono text-13 text-text-3">{labels.get(e.id) ?? i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-15 text-text">{def?.name ?? e.exerciseId}</span>
                  <span className="block font-mono text-13 text-text-2">{prescriptionLine(e, unit, def)}</span>
                </span>
              </li>
            );
          })}
        </ol>
        {note ? <p className="text-13 text-text-2">{note}</p> : null}
      </section>

      <div className="sticky -bottom-5 -mx-gutter -mb-5 flex flex-col gap-1 border-t border-border bg-surface px-gutter pt-3 pb-[calc(20px+var(--safe-bottom))] md:-mx-6 md:px-6">
        <Button variant="ember" size="lg" block loading={starting} disabled={built.workout.exercises.length === 0 || (past && pastStart == null)} onClick={start}>
          {past ? "Log it" : "Start"}
        </Button>
        <div className="flex flex-wrap justify-center gap-x-1">
          {past ? null : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onClose();
                onEdit(built.workout);
              }}
            >
              Edit first
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={startEmpty}>
            Empty workout
          </Button>
          <Button variant="ghost" size="sm" aria-pressed={past} onClick={() => setPast((p) => !p)}>
            {past ? "Today instead" : "Log a past workout"}
          </Button>
        </div>
      </div>
    </div>
  );
}
