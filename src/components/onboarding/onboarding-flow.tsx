"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { safeNext } from "@/lib/safe-next";
import { ChevronLeft } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { Button } from "@/components/ui/button";
import { Chip, ChipGroup } from "@/components/ui/chip";
import { IconButton } from "@/components/ui/icon-button";
import { NumberField } from "@/components/ui/number-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TextField } from "@/components/ui/text-field";
import { toast } from "@/components/ui/toast";
import { ScoreRing } from "@/components/charts/score-ring";
import { useProfile } from "@/data/hooks";
import {
  create,
  defaultPreferences,
  put,
  saveProfile,
  updateProgramState,
  newId,
} from "@/data/repo";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS, PILLAR_WEIGHTS, PROGRAM_TEMPLATES, estimateDurationMin, formatMass, getExercise, type Equipment, type ExperienceLevel, type AuditContext, type Pillar, type TrainingGoal, prefsPatch, type PlanPrefs } from "@/domain";
import { cn } from "@/lib/cn";
import { ChoiceList } from "./choice-list";
import { PlanPreferencesForm } from "@/components/programs/plan-preferences-form";
import { PlanPreview } from "@/components/programs/plan-preview";
import {
  KNOWN_LIFTS,
  STEPS,
  buildOnboardingRecords,
  firstInvalidStep,
  liftE1rmKg,
  draftPlanPrefs,
  equipmentOf,
  planFor,
  planReportFor,
  restoreDraft,
  validateStep,
  type DraftErrors,
  type EquipmentPreset,
  type OnboardingDraft,
  type StepId,
} from "./draft";

const STORAGE_KEY = "credo.onboarding.v1";
const QUESTION_STEPS = STEPS.filter((s) => s !== "welcome");

function readStored(): unknown {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStored(d: OnboardingDraft | null) {
  try {
    if (d) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(d));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private mode or storage full: answers stay in memory for this visit.
  }
}

/** How many onboarding entries this tab has pushed onto the history stack (survives reloads). */
const DEPTH_KEY = "credo.onboarding.depth";
const NEXT_KEY = "credo-onboarding-next";
function depth(delta = 0): number {
  try {
    const n = Math.max(0, Number(window.sessionStorage.getItem(DEPTH_KEY) ?? 0) + delta);
    window.sessionStorage.setItem(DEPTH_KEY, String(n));
    return n;
  } catch {
    return 0;
  }
}

function isStep(s: string | null): s is StepId {
  return s !== null && (STEPS as readonly string[]).includes(s);
}

/** One question per screen. Answers persist in localStorage, the step lives in the URL. */
export function OnboardingFlow() {
  const params = useSearchParams();
  const router = useRouter();
  const profile = useProfile();
  const requested = params.get("step");
  const step: StepId = isStep(requested) ? requested : "welcome";
  const [draft, setDraft] = useState<OnboardingDraft>(() =>
    restoreDraft(readStored(), navigator.language),
  );
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const finishing = useRef(false);

  const patch = useCallback((p: Partial<OnboardingDraft>) => {
    setDraft((d) => {
      const next = { ...d, ...p };
      writeStored(next);
      return next;
    });
    setErrors((e) => {
      const keys = Object.keys(p);
      if (keys.length === 0) return e;
      const copy = { ...e };
      for (const k of keys) delete copy[k as keyof DraftErrors];
      if (p.lifts)
        for (const k of Object.keys(copy))
          if (k.startsWith("lift:")) delete copy[k as keyof DraftErrors];
      if (p.heightCm !== undefined || p.heightFt !== undefined || p.heightIn !== undefined)
        delete copy.height;
      if (p.weight !== undefined || p.massUnit !== undefined) delete copy.weight;
      if (p.equipment !== undefined || p.equipmentPreset !== undefined) delete copy.equipment;
      return copy;
    });
  }, []);

  const go = useCallback((next: StepId, mode: "push" | "replace" = "push") => {
    const url = next === "welcome" ? "/app/onboarding" : `/app/onboarding?step=${next}`;
    if (mode === "push") {
      window.history.pushState(null, "", url);
      depth(1);
    } else window.history.replaceState(null, "", url);
    setErrors({});
    window.scrollTo({ top: 0 });
  }, []);

  // A reload deep in the flow with earlier answers missing resumes at the first gap.
  useEffect(() => {
    const gap = firstInvalidStep(draft, step);
    if (gap && gap !== step) window.history.replaceState(null, "", `/app/onboarding?step=${gap}`);
    // Only when the step changes from outside (reload, browser navigation).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // Where to go when done: `?next=` (a shared program, a deep link), kept for the whole flow.
  // (From the router, not window.location: on a client navigation the URL updates after render.)
  const [nextPath] = useState(() => {
    const fromUrl = params.get("next");
    try {
      if (fromUrl) window.sessionStorage.setItem(NEXT_KEY, safeNext(fromUrl));
      return safeNext(fromUrl ?? window.sessionStorage.getItem(NEXT_KEY));
    } catch {
      return safeNext(fromUrl);
    }
  });

  // Someone who has finished onboarding has nothing to do here.
  useEffect(() => {
    if (profile?.onboardedAt && !finishing.current) router.replace(nextPath);
  }, [profile, router, nextPath]);

  const index = QUESTION_STEPS.indexOf(step as (typeof QUESTION_STEPS)[number]);

  function next() {
    const e = validateStep(step, draft);
    if (Object.keys(e).length > 0) {
      setErrors(e);
      // Bring the first problem into view and focus it, so the message is read out.
      requestAnimationFrame(() => {
        const first = document.querySelector<HTMLElement>('[aria-invalid="true"]');
        first?.focus({ preventScroll: true });
        first?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
      return;
    }
    const i = STEPS.indexOf(step);
    const n = STEPS[i + 1];
    if (n) go(n);
  }

  function back() {
    const i = STEPS.indexOf(step);
    const prev = STEPS[Math.max(0, i - 1)]!;
    if (depth() > 0) {
      depth(-1);
      window.history.back();
    } else go(prev, "replace");
  }

  async function finish() {
    const e = {
      ...validateStep("about", draft),
      ...validateStep("experience", draft),
      ...validateStep("lifts", draft),
    };
    if (Object.keys(e).length > 0) {
      const gap = firstInvalidStep(draft, "plan");
      if (gap) go(gap);
      return;
    }
    setSaving(true);
    finishing.current = true;
    try {
      const now = Date.now();
      const records = buildOnboardingRecords(draft, defaultPreferences(), now, {
        gym: newId(),
        program: newId(),
      });
      await put("gymProfiles", records.gym);
      await put("preferences", { ...records.preferences, id: "me" });
      for (const b of records.benchmarks) await create("benchmarkResults", b);
      await put("programs", records.program);
      await updateProgramState({
        activeProgramId: records.program.id,
        startedAt: now,
        week: 1,
        nextDayIndex: 0,
      });
      await saveProfile(records.profile);
      writeStored(null);
      try {
        window.sessionStorage.removeItem(DEPTH_KEY);
        window.sessionStorage.removeItem(NEXT_KEY);
      } catch {
        // Storage unavailable: nothing to clear.
      }
      router.replace(nextPath);
      // The flow may be kept alive by the router: if it is ever shown again, it must send a
      // finished profile on rather than stay on its last step.
      finishing.current = false;
    } catch {
      finishing.current = false;
      setSaving(false);
      toast({
        title: "Could not save your plan",
        description: "Your answers are kept. Try again.",
        type: "error",
      });
    }
  }

  if (step === "welcome") return <Welcome onStart={next} />;

  return (
    <Screen>
      <div className="flex min-h-[calc(100dvh-var(--safe-bottom))] flex-col">
        <header className="sticky top-0 z-20 -mx-gutter bg-bg/92 px-gutter pt-safe backdrop-blur-xl lg:-mx-8 lg:px-8">
          <div className="flex h-14 items-center gap-2">
            <IconButton label="Back" icon={<ChevronLeft />} onClick={back} className="-ml-2.5" />
            <ol
              aria-label={`Step ${index + 1} of ${QUESTION_STEPS.length}`}
              className="flex flex-1 gap-1"
            >
              {QUESTION_STEPS.map((s, i) => (
                <li
                  key={s}
                  aria-current={i === index ? "step" : undefined}
                  className={cn(
                    "h-1 flex-1 rounded-full transition-colors duration-300",
                    i <= index ? "bg-text" : "bg-border",
                  )}
                />
              ))}
            </ol>
            <span className="w-12 text-right font-mono text-13 text-text-3">
              {index + 1}/{QUESTION_STEPS.length}
            </span>
          </div>
        </header>

        <div key={step} className="flex flex-1 animate-rise flex-col pt-6 pb-8">
          {step === "about" ? <AboutStep d={draft} patch={patch} errors={errors} /> : null}
          {step === "experience" ? (
            <ExperienceStep d={draft} patch={patch} errors={errors} />
          ) : null}
          {step === "goal" ? <GoalStep d={draft} patch={patch} /> : null}
          {step === "schedule" ? <ScheduleStep d={draft} patch={patch} /> : null}
          {step === "style" ? <StyleStep d={draft} patch={patch} /> : null}
          {step === "equipment" ? <EquipmentStep d={draft} patch={patch} errors={errors} /> : null}
          {step === "lifts" ? <LiftsStep d={draft} patch={patch} errors={errors} /> : null}
          {step === "plan" ? <PlanStep d={draft} patch={patch} /> : null}
        </div>

        <footer className="sticky bottom-0 z-20 -mx-gutter mt-auto border-t border-border bg-bg/92 px-gutter pt-3 pb-[max(12px,var(--safe-bottom))] backdrop-blur-xl lg:-mx-8 lg:px-8">
          {step === "plan" ? (
            <Button variant="ember" size="lg" block loading={saving} onClick={finish}>
              Start training
            </Button>
          ) : step === "lifts" ? (
            <div className="flex gap-3">
              <Button
                variant="secondary"
                size="lg"
                className="flex-1"
                onClick={() => {
                  patch({
                    lifts: {
                      bench_press: { weight: null, reps: null },
                      back_squat: { weight: null, reps: null },
                      hex_bar_deadlift: { weight: null, reps: null },
                    },
                  });
                  go("plan");
                }}
              >
                Skip
              </Button>
              <Button variant="primary" size="lg" className="flex-1" onClick={next}>
                Continue
              </Button>
            </div>
          ) : (
            <Button variant="primary" size="lg" block onClick={next}>
              Continue
            </Button>
          )}
        </footer>
      </div>
    </Screen>
  );
}

function StepTitle({ title, body }: { title: ReactNode; body?: ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="font-display display-tight text-balance text-44 text-text">{title}</h1>
      {body ? <p className="mt-3 max-w-prose text-15 text-text-2">{body}</p> : null}
    </div>
  );
}

type StepProps = {
  d: OnboardingDraft;
  patch: (p: Partial<OnboardingDraft>) => void;
  errors?: DraftErrors;
};

// ───────────────────────────── welcome ─────────────────────────────

const PILLARS: Array<{ pillar: Pillar; name: string; line: string; dot: string }> = [
  {
    pillar: "strength",
    name: "Strength",
    line: "Lift, carry and get up off the floor for decades.",
    dot: "bg-strength",
  },
  {
    pillar: "cardio",
    name: "Cardio",
    line: "Zone 2 base and a VO₂ max that keeps you capable.",
    dot: "bg-cardio",
  },
  {
    pillar: "stability",
    name: "Stability",
    line: "Balance, core and mobility that keep you unbroken.",
    dot: "bg-stability",
  },
  {
    pillar: "nutrition",
    name: "Protein",
    line: "One number a day to hold on to muscle.",
    dot: "bg-nutrition",
  },
];

function Welcome({ onStart }: { onStart: () => void }) {
  const ring = useMemo(
    () =>
      Object.fromEntries(
        PILLARS.map((p) => [p.pillar, { score: 100, weight: PILLAR_WEIGHTS[p.pillar] }]),
      ) as Record<Pillar, { score: number; weight: number }>,
    [],
  );
  return (
    <Screen>
      <div className="flex min-h-[calc(100dvh-var(--safe-bottom))] flex-col pt-safe">
        <div className="flex flex-1 flex-col items-center pt-10 text-center">
          <ScoreRing
            score={null}
            tier="Your Credo Score"
            pillars={ring}
            size={200}
            label="Credo Score, four pillars"
          />
          <h1 className="mt-10 font-display display-tight text-balance text-44 text-text">
            Train for the body you want today, and need at 80.
          </h1>
          <p className="mt-4 max-w-sm text-15 text-text-2">
            Credo scores four pillars of a long, capable life and plans the training that moves
            them.
          </p>
          <ul className="mt-10 w-full max-w-md divide-y divide-border border-y border-border text-left">
            {PILLARS.map((p) => (
              <li key={p.pillar} className="flex items-baseline gap-3 py-3.5">
                <span
                  aria-hidden
                  className={cn("mt-1.5 size-2 shrink-0 self-start rounded-full", p.dot)}
                />
                <span className="w-20 shrink-0 text-15 font-semibold text-text">{p.name}</span>
                <span className="text-15 text-text-2">{p.line}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 pt-10 pb-[max(20px,var(--safe-bottom))]">
          <Button variant="ember" size="lg" block onClick={onStart}>
            Get started
          </Button>
          <Link
            href="/login"
            className="flex min-h-11 items-center px-3 text-15 text-text-2 underline-offset-4 hover:text-text hover:underline"
          >
            I already have an account
          </Link>
        </div>
      </div>
    </Screen>
  );
}

// ───────────────────────────── about you ─────────────────────────────

function AboutStep({ d, patch, errors = {} }: StepProps) {
  return (
    <>
      <StepTitle
        title="About you"
        body="So Credo can compare you with people like you and set sensible starting loads."
      />
      <div className="flex flex-col gap-6">
        <TextField
          label="Name"
          value={d.name}
          onChange={(e) => patch({ name: e.target.value })}
          autoComplete="given-name"
          placeholder="What should we call you?"
          error={errors.name}
        />
        <NumberField
          label="Age"
          value={d.age}
          onValueChange={(v) => patch({ age: v })}
          integer
          min={0}
          max={120}
          unit="years"
          error={errors.age}
        />
        <div>
          <span className="mb-2 block text-15 font-medium text-text">Compare me with</span>
          <BigPicker
            label="Compare me with"
            options={["female", "male"] as const}
            labels={{ female: "Women's standards", male: "Men's standards" }}
            value={d.sex}
            onChange={(v) => patch({ sex: v })}
            className="grid-cols-2"
            textClassName="font-sans text-15 font-medium"
          />
          <p className="mt-2 text-13 text-text-2">
            Strength and fitness norms differ by sex. Pick the standards you want to be measured
            against.
          </p>
          {errors.sex ? (
            <p role="alert" className="mt-1 text-13 text-danger-ink">
              {errors.sex}
            </p>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <ChoiceSegment
            label="Weight in"
            value={d.massUnit}
            options={[
              { value: "lb", label: "lb" },
              { value: "kg", label: "kg" },
            ]}
            onChange={(v) => patch({ massUnit: v, weight: null })}
          />
          <ChoiceSegment
            label="Distance in"
            value={d.distanceUnit}
            options={[
              { value: "mi", label: "mi" },
              { value: "km", label: "km" },
            ]}
            onChange={(v) => patch({ distanceUnit: v })}
          />
        </div>
        <NumberField
          label="Weight"
          value={d.weight}
          onValueChange={(v) => patch({ weight: v })}
          min={0}
          max={1000}
          maxDecimals={1}
          unit={d.massUnit}
          hint="Sets your starting loads and protein target."
          error={errors.weight}
        />
        {d.massUnit === "kg" ? (
          <NumberField
            label="Height (optional)"
            value={d.heightCm}
            onValueChange={(v) => patch({ heightCm: v })}
            min={0}
            max={300}
            integer
            unit="cm"
            error={errors.height}
          />
        ) : (
          <fieldset>
            <legend className="sr-only">Height (optional)</legend>
            <div className="grid grid-cols-2 gap-3">
              <NumberField
                label="Height (optional)"
                value={d.heightFt}
                onValueChange={(v) => patch({ heightFt: v })}
                integer
                min={0}
                max={8}
                unit="ft"
                error={errors.height}
              />
              <NumberField
                label="Inches"
                value={d.heightIn}
                onValueChange={(v) => patch({ heightIn: v })}
                min={0}
                max={11.9}
                maxDecimals={1}
                unit="in"
              />
            </div>
          </fieldset>
        )}
      </div>
    </>
  );
}

function ChoiceSegment<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V | null;
  options: Array<{ value: V; label: string }>;
  onChange: (v: V) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-15 font-medium text-text">{label}</span>
      <SegmentedControl
        label={label}
        value={(value ?? "") as V}
        options={options}
        onValueChange={onChange}
      />
    </div>
  );
}

// ───────────────────────────── experience, goal, schedule ─────────────────────────────

const EXPERIENCE: Array<{ value: ExperienceLevel; title: string; description: string }> = [
  {
    value: "beginner",
    title: "Beginner",
    description:
      "New to lifting, or back after a long break. We'll teach the patterns and start light.",
  },
  {
    value: "intermediate",
    title: "Intermediate",
    description: "You've trained consistently for a year or more and know the main lifts.",
  },
  {
    value: "advanced",
    title: "Advanced",
    description:
      "Several years of structured training. You know your numbers and how to push them.",
  },
];

function ExperienceStep({ d, patch, errors = {} }: StepProps) {
  return (
    <>
      <StepTitle
        title="How much have you trained?"
        body="This sets exercise difficulty and how conservative your first loads are."
      />
      <ChoiceList
        label="Experience"
        value={d.experience}
        onValueChange={(v) => patch({ experience: v })}
        options={EXPERIENCE}
        error={errors.experience}
      />
    </>
  );
}

const GOALS: Array<{ value: TrainingGoal; title: string; description: string; tag?: string }> = [
  {
    value: "longevity",
    title: "Longevity",
    description: "Balanced strength, cardio and stability for a long, capable life.",
    tag: "Recommended",
  },
  {
    value: "build_muscle",
    title: "Build muscle",
    description: "More volume in the 8–12 rep range, more protein.",
  },
  {
    value: "increase_strength",
    title: "Increase strength",
    description: "Heavier compound lifts in lower rep ranges.",
  },
  {
    value: "get_lean",
    title: "Get lean",
    description: "Keep muscle while you lose fat, with denser sessions.",
  },
  {
    value: "general_fitness",
    title: "General fitness",
    description: "A bit of everything, nothing extreme.",
  },
];

function GoalStep({ d, patch }: StepProps) {
  return (
    <>
      <StepTitle
        title="What are you training for?"
        body="Your goal shapes rep ranges, intensity and your protein target."
      />
      <ChoiceList
        label="Goal"
        value={d.goal}
        onValueChange={(v) => patch({ goal: v })}
        options={GOALS}
      />
    </>
  );
}

function prefsToDraft(p: PlanPrefs): Partial<OnboardingDraft> {
  return {
    daysPerWeek: p.daysPerWeek,
    sessionMinutes: p.sessionMinutes,
    split: p.split,
    emphasis: p.emphasis,
    repRange: p.repRange,
    supersetStyle: p.supersetStyle,
  };
}

function ScheduleStep({ d, patch }: StepProps) {
  return (
    <>
      <StepTitle
        title="How much time do you have?"
        body="Be realistic. A plan you keep beats a plan you skip."
      />
      <PlanPreferencesForm
        sections={["schedule"]}
        value={draftPlanPrefs(d)}
        onChange={(p) => patch(prefsToDraft(p))}
      />
    </>
  );
}

function StyleStep({ d, patch }: StepProps) {
  return (
    <>
      <StepTitle
        title="How do you like to lift?"
        body="Sensible defaults are already picked for your goal. Change anything that doesn't sound like you."
      />
      <PlanPreferencesForm
        sections={["style"]}
        value={draftPlanPrefs(d)}
        onChange={(p) => patch(prefsToDraft(p))}
      />
    </>
  );
}

function BigPicker<V extends string | number>({
  label,
  options,
  labels,
  value,
  onChange,
  className,
  textClassName,
}: {
  label: string;
  options: readonly V[];
  labels?: Partial<Record<V, string>>;
  value: V | null;
  onChange: (v: V) => void;
  className?: string;
  textClassName?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid grid-cols-5 gap-2", className)}>
      {options.map((o) => {
        const selected = o === value;
        return (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o)}
            className={cn(
              "flex h-16 items-center justify-center rounded-card border font-mono text-22 transition-[background-color,border-color,color,transform] duration-150 active:scale-95",
              selected
                ? "border-text bg-text text-bg"
                : "border-border bg-surface text-text hover:border-border-strong",
              textClassName,
            )}
          >
            {labels?.[o] ?? o}
          </button>
        );
      })}
    </div>
  );
}

// ───────────────────────────── equipment ─────────────────────────────

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  barbell: "Barbell",
  dumbbell: "Dumbbells",
  kettlebell: "Kettlebells",
  cable: "Cable machine",
  machine: "Machines",
  bodyweight: "Bodyweight",
  bands: "Bands",
  pull_up_bar: "Pull-up bar",
  bench: "Bench",
  rack: "Squat rack",
  trap_bar: "Trap bar",
  medicine_ball: "Medicine ball",
  rower: "Rower",
  bike: "Bike",
};

const PRESETS: Array<{ value: EquipmentPreset; title: string; description: string }> = [
  {
    value: "full_gym",
    title: "Full gym",
    description: "Barbells, racks, dumbbells, cables and machines.",
  },
  {
    value: "dumbbells_home",
    title: "Home with dumbbells",
    description: "A pair of dumbbells and your bodyweight.",
  },
  {
    value: "bodyweight_only",
    title: "Bodyweight only",
    description: "No equipment. Anywhere, any time.",
  },
];

function EquipmentStep({ d, patch, errors = {} }: StepProps) {
  const choices = ALL_EQUIPMENT.filter((e) => e !== "bodyweight");
  return (
    <>
      <StepTitle
        title="Where do you train?"
        body="Pick the closest match, then adjust. Credo only plans exercises you can do."
      />
      <ChoiceList
        label="Equipment preset"
        value={d.equipmentPreset}
        onValueChange={(v) => patch({ equipmentPreset: v, equipment: [...EQUIPMENT_PRESETS[v]] })}
        options={PRESETS}
      />
      <div className="mt-8">
        <p aria-hidden className="mb-3 text-15 font-medium text-text">
          Equipment you have
        </p>
        <ChipGroup
          label="Equipment you have"
          multiple
          value={d.equipment.filter((e) => e !== "bodyweight")}
          onValueChange={(v) => patch({ equipment: [...(v as Equipment[]), "bodyweight"] })}
        >
          {choices.map((e) => (
            <Chip key={e} value={e}>
              {EQUIPMENT_LABEL[e]}
            </Chip>
          ))}
        </ChipGroup>
        {errors.equipment ? (
          <p role="alert" className="mt-2 text-13 text-danger-ink">
            {errors.equipment}
          </p>
        ) : null}
      </div>
    </>
  );
}

// ───────────────────────────── known lifts ─────────────────────────────

function LiftsStep({ d, patch, errors = {} }: StepProps) {
  return (
    <>
      <StepTitle
        title="Know your numbers?"
        body="Optional. A recent set of 1–12 reps makes your starting loads personal. Skip it and Credo starts conservatively."
      />
      <div className="flex flex-col gap-4">
        {KNOWN_LIFTS.map((l) => {
          const v = d.lifts[l.id];
          const e1rm = liftE1rmKg(v, d.massUnit);
          const set = (p: Partial<typeof v>) =>
            patch({ lifts: { ...d.lifts, [l.id]: { ...v, ...p } } });
          const err = errors[`lift:${l.id}`];
          return (
            <fieldset key={l.id} className="rounded-card border border-border bg-surface p-4">
              <legend className="sr-only">{l.name}</legend>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <span aria-hidden className="text-17 font-semibold text-text">
                  {l.name}
                </span>
                <span className="font-mono text-13 text-text-2">
                  {e1rm ? `≈ ${formatMass(e1rm, d.massUnit)} 1RM` : ""}
                </span>
              </div>
              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                <NumberField
                  className="min-w-0"
                  label={`${l.name} weight`}
                  hideLabel
                  value={v.weight}
                  onValueChange={(x) => set({ weight: x })}
                  min={0}
                  max={2000}
                  maxDecimals={1}
                  unit={d.massUnit}
                  placeholder="Weight"
                />
                <span aria-hidden className="pb-3.5 text-17 text-text-3">
                  ×
                </span>
                <NumberField
                  className="min-w-0"
                  label={`${l.name} reps`}
                  hideLabel
                  value={v.reps}
                  onValueChange={(x) => set({ reps: x })}
                  integer
                  min={0}
                  max={50}
                  unit="reps"
                  placeholder="Reps"
                />
              </div>
              {err ? (
                <p role="alert" className="mt-2 text-13 text-danger-ink">
                  {err}
                </p>
              ) : null}
            </fieldset>
          );
        })}
      </div>
    </>
  );
}

// ───────────────────────────── plan ─────────────────────────────

const MCGILL = new Set(["bird_dog", "mcgill_curlup", "side_plank"]);

function PlanStep({ d, patch }: StepProps) {
  const [browsing, setBrowsing] = useState(d.plan !== "adaptive");
  const [now] = useState(() => Date.now());
  const program = useMemo(() => planFor(d, now, { program: "preview" }), [d, now]);
  const report = useMemo(() => (d.plan === "adaptive" ? planReportFor(d, now, { program: "preview" }) : null), [d, now]);
  const prefs = draftPlanPrefs(d);
  const ctx = useMemo<AuditContext>(
    () => ({
      goal: d.goal,
      experience: d.experience ?? "beginner",
      emphasis: prefs.emphasis,
      sessionMinutes: d.sessionMinutes,
      age: d.age ?? undefined,
      equipment: equipmentOf(d),
    }),
    [d, prefs.emphasis],
  );
  const noFavourites = useMemo(() => new Set<string>(), []);
  const name = d.name.trim();

  return (
    <>
      <StepTitle
        title={name ? `${name}, your first week` : "Your first week"}
        body={
          d.plan === "adaptive"
            ? "Built for your goal, schedule and equipment. It adapts as you log: loads rise when sets feel easy and back off when they don't."
            : program.summary
        }
      />

      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-17 font-semibold text-text">{program.name}</h2>
        <span className="label-caps text-text-2">{program.days.length} sessions a week</span>
      </div>
      {report ? (
        <PlanPreview
          report={report}
          sessionMinutes={d.sessionMinutes}
          ctx={ctx}
          custom={[]}
          favorites={noFavourites}
          lifter={{ experience: d.experience ?? "beginner", emphasis: prefs.emphasis }}
          prefs={prefsPatch(prefs)}
          goal={d.goal}
        />
      ) : (
      <ol className="flex flex-col gap-3">
        {program.days.map((day, i) => {
          const minutes = estimateDurationMin(day.exercises);
          const primer = day.exercises.filter((e) => MCGILL.has(e.exerciseId));
          const main =
            primer.length === 3
              ? day.exercises.filter((e) => !MCGILL.has(e.exerciseId))
              : day.exercises;
          return (
            <li key={day.id} className="rounded-card border border-border bg-surface p-4">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-15 font-semibold text-text">
                  <span className="mr-2 font-mono text-13 text-text-3">D{i + 1}</span>
                  {day.label}
                </span>
                <span className="shrink-0 font-mono text-13 text-text-2">~{minutes} min</span>
              </div>
              {primer.length > 0 ? (
                <p className="mt-1.5 text-13 text-text-3">Starts with the McGill Big 3</p>
              ) : null}
              <p className="mt-1 text-13 leading-5 text-text-2">
                {main.map((e) => getExercise(e.exerciseId)?.name ?? e.exerciseId).join(" · ")}
              </p>
            </li>
          );
        })}
      </ol>
      )}

      <div className="mt-8">
        {browsing ? (
          <ChoiceList
            label="Plan"
            value={d.plan}
            onValueChange={(v) => patch({ plan: v })}
            options={[
              {
                value: "adaptive",
                title: "Your adaptive plan",
                tag: "Recommended",
                description: "Generated for your answers. Adapts every session.",
              },
              ...PROGRAM_TEMPLATES.map((t) => ({
                value: t.id,
                title: t.name,
                description: t.summary,
                meta: `${t.daysPerWeek} days a week · ${t.difficulty}`,
              })),
            ]}
          />
        ) : (
          <button
            type="button"
            onClick={() => setBrowsing(true)}
            className="flex min-h-11 w-full items-center justify-center text-15 font-medium text-text-2 underline-offset-4 hover:text-text hover:underline"
          >
            Or pick a program from the library
          </button>
        )}
      </div>
    </>
  );
}
