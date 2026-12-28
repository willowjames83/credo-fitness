"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { safeNext } from "@/lib/safe-next";
import { Check, ChevronLeft } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { Button } from "@/components/ui/button";
import { Chip, ChipGroup } from "@/components/ui/chip";
import { Sheet } from "@/components/ui/sheet";
import { IconButton } from "@/components/ui/icon-button";
import { ListRow } from "@/components/ui/list-row";
import { NumberField } from "@/components/ui/number-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TextField } from "@/components/ui/text-field";
import { toast } from "@/components/ui/toast";
import { useProfile } from "@/data/hooks";
import {
  create,
  defaultPreferences,
  put,
  saveProfile,
  updateProgramState,
  newId,
} from "@/data/repo";
import { ALL_EQUIPMENT, EQUIPMENT_PRESETS, PROGRAM_TEMPLATES, estimateDurationMin, formatMass, getExercise, liftingStyleParts, type Equipment, type ExperienceLevel, type AuditContext, type TrainingGoal, prefsPatch, planPrefsOf, type PlanPrefs, type RepRangePreference, SCORE_CATEGORIES, type ScoreCategory } from "@/domain";
import { PILLAR_META } from "@/components/progress/pillar-meta";
import { REP_RANGE_CHOICES, accessoryRange } from "@/lib/programming";
import { cn } from "@/lib/cn";
import { ChoiceList } from "./choice-list";
import { MovementPhoto } from "@/components/exercises/movement-photo";
import { PHOTOS } from "@/lib/movement-photos";
import { PillarNames } from "./pillar-names";
import { useKeyboardInset } from "./keyboard-inset";
import { PlanPreferencesForm } from "@/components/programs/plan-preferences-form";
import { PlanPreview } from "@/components/programs/plan-preview";
import {
  CHOICE_STEPS,
  KNOWN_LIFTS,
  answeredPatch,
  buildOnboardingRecords,
  firstInvalidStep,
  hasAnyLift,
  isAnswered,
  isStep,
  liftE1rmKg,
  massUnitPatch,
  draftPlanPrefs,
  goalPatch,
  trackedCategories,
  equipmentOf,
  nextStep,
  planFor,
  planReportFor,
  previousStep,
  progressOf,
  restoreDraft,
  stepDirection,
  validateStep,
  type DraftErrors,
  type EquipmentPreset,
  type OnboardingDraft,
  type StepId,
} from "./draft";

const STORAGE_KEY = "credo.onboarding.v1";
/** How long a tapped choice shows as selected before the next step comes in. */
const CHOICE_BEAT_MS = 200;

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

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

/**
 * One question per screen. Answers persist in localStorage and the step lives in the URL, so a
 * reload resumes where it was and the browser's Back goes one step back. Single-choice steps
 * advance on the tap; the rest have one button at the bottom that stays above the keyboard.
 */
export function OnboardingFlow() {
  const params = useSearchParams();
  const router = useRouter();
  const profile = useProfile();
  const requested = params.get("step");
  const fromUrl: StepId = isStep(requested) ? requested : "welcome";
  // The step being moved to is rendered at once, inside the tap's own event, until the URL
  // catches up: focusing its first field there is what lets a phone keep its keyboard up.
  const [pending, setPending] = useState<StepId | null>(null);
  const [seenUrl, setSeenUrl] = useState(fromUrl);
  if (seenUrl !== fromUrl) {
    setSeenUrl(fromUrl);
    // Let go of the pending step once the router agrees with the address bar. While it is still
    // catching up (it reports an older push after a pop), the pending step stays on screen.
    const actual = new URLSearchParams(window.location.search).get("step");
    if (fromUrl === (isStep(actual) ? actual : "welcome")) setPending(null);
  }
  const step: StepId = pending ?? fromUrl;
  // The browser's Back and Forward: the address bar is the truth at once. The router's copy of
  // the URL can lag a step behind (a push it has not processed yet followed by a pop leaves it
  // where it was), and waiting for it to change would strand the screen on the old step.
  useEffect(() => {
    const onPop = () => {
      const s = new URLSearchParams(window.location.search).get("step");
      setPending(isStep(s) ? s : "welcome");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const [draft, setDraft] = useState<OnboardingDraft>(() =>
    restoreDraft(readStored(), navigator.language),
  );
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const finishing = useRef(false);
  const keyboard = useKeyboardInset();
  const [exactEquipment, setExactEquipment] = useState(
    () => !sameEquipment(draft.equipment, EQUIPMENT_PRESETS[draft.equipmentPreset]),
  );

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
    flushSync(() => {
      setPending(next);
      setErrors({});
    });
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

  // Each new step slides in from the side it comes from (under reduced motion it just appears)
  // and takes focus, so screen readers announce it.
  const body = useRef<HTMLDivElement>(null);
  /** The step on screen (also read by the choice timer, to know whether the person moved on). */
  const shown = useRef<StepId>(step);
  useLayoutEffect(() => {
    const from = shown.current;
    shown.current = step;
    if (from === step) return;
    const el = body.current;
    if (!el) return;
    const dir = stepDirection(from, step);
    if (!prefersReducedMotion() && typeof el.animate === "function") {
      el.animate(
        [
          { opacity: 0, transform: `translateX(${dir * 28}px)` },
          { opacity: 1, transform: "none" },
        ],
        { duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" },
      );
    }
    // Moving forward into a form, its first field takes focus (the keyboard stays up from name to
    // age); everywhere else the heading does.
    const target =
      (step === "name" || step === "about") && dir > 0
        ? el.querySelector<HTMLElement>("input")
        : el.querySelector<HTMLElement>("h1");
    target?.focus({ preventScroll: true });
  }, [step]);

  // A tapped choice shows as selected for a beat, then the next step comes in.
  const timer = useRef<number | null>(null);
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  function advance(from: StepId, d: OnboardingDraft) {
    const n = nextStep(from, d);
    if (n) go(n);
  }

  function choose(from: StepId, p: Partial<OnboardingDraft>) {
    const after = { ...draft, ...p, ...answeredPatch(draft, from) };
    patch({ ...p, ...answeredPatch(draft, from) });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      // The person may have gone back (or the browser did) during the beat.
      if (shown.current === from) advance(from, after);
    }, CHOICE_BEAT_MS);
  }

  function next() {
    const e = validateStep(step, draft);
    if (Object.keys(e).length > 0) {
      setErrors(e);
      // Bring the first problem into view and focus it, so the message is read out.
      requestAnimationFrame(() => {
        const first = document.querySelector<HTMLElement>('[aria-invalid="true"]');
        first?.focus({ preventScroll: true });
        first?.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
      });
      return;
    }
    const d = CHOICE_STEPS.has(step) ? { ...draft, ...answeredPatch(draft, step) } : draft;
    if (d !== draft) patch(answeredPatch(draft, step));
    advance(step, d);
  }

  function back() {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    if (depth() > 0) {
      depth(-1);
      window.history.back();
    } else go(previousStep(step, draft), "replace");
  }

  async function finish() {
    const e = {
      ...validateStep("name", draft),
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

  // Whether this step was already answered when it came on screen (coming back to it). Only then
  // does a single-choice step show Continue: on a first visit the tap is the answer, and the
  // button must not appear under the finger during the beat before the next step.
  const [entry, setEntry] = useState(() => ({ step, answered: isAnswered(draft, step) }));
  if (entry.step !== step) setEntry({ step, answered: isAnswered(draft, step) });

  const stepProps = { d: draft, patch, errors };
  let content: ReactNode = null;
  if (step === "name") content = <NameStep {...stepProps} />;
  else if (step === "about") content = <AboutStep {...stepProps} />;
  else if (step === "experience")
    content = <ExperienceStep {...stepProps} onChoose={(v) => choose("experience", { experience: v })} />;
  else if (step === "goal") content = <GoalStep {...stepProps} onChoose={(v) => choose("goal", { goal: v })} />;
  else if (step === "track") content = <TrackStep {...stepProps} />;
  else if (step === "reps") content = <RepsStep {...stepProps} onChoose={(v) => choose("reps", { repRange: v })} />;
  else if (step === "schedule") content = <ScheduleStep {...stepProps} />;
  else if (step === "equipment")
    content = (
      <EquipmentStep
        {...stepProps}
        exact={exactEquipment || Boolean(errors.equipment)}
        onExact={() => setExactEquipment(true)}
        onChoose={(v) => choose("equipment", { equipmentPreset: v, equipment: [...EQUIPMENT_PRESETS[v]] })}
      />
    );
  else if (step === "lifts") content = <LiftsStep {...stepProps} />;
  else if (step === "plan") content = <PlanStep {...stepProps} />;

  // The one button at the bottom. A single-choice step has none until it was answered (the
  // tap is the answer); coming back to it, Continue keeps the choice.
  let action: ReactNode = null;
  if (step === "welcome") action = null;
  else if (step === "plan")
    action = (
      <Button variant="ember" size="lg" block loading={saving} onClick={finish}>
        Start training
      </Button>
    );
  else if (step === "lifts")
    action = hasAnyLift(draft) ? (
      <Button variant="primary" size="lg" block onClick={next}>
        Continue
      </Button>
    ) : (
      <Button variant="secondary" size="lg" block onClick={next}>
        Skip
      </Button>
    );
  else if (!CHOICE_STEPS.has(step) || entry.answered || (step === "equipment" && exactEquipment))
    action = (
      <Button variant="primary" size="lg" block onClick={next}>
        Continue
      </Button>
    );

  return (
    <Screen>
      <div className="mx-auto flex min-h-[calc(100dvh-var(--safe-bottom))] w-full max-w-[480px] flex-col">
        {step === "welcome" ? null : (
          <header className="sticky top-0 z-20 -mx-gutter bg-bg/92 px-gutter pt-safe backdrop-blur-xl">
            <div className="flex h-14 items-center gap-3">
              <IconButton label="Back" icon={<ChevronLeft />} onClick={back} className="-ml-2.5" />
              <Progress value={progressOf(step)} />
              {/* Balances the back button so the bar sits centred. */}
              <span aria-hidden className="w-8 shrink-0" />
            </div>
          </header>
        )}

        <div key={step} ref={body} className="flex flex-1 flex-col">
          {step === "welcome" ? (
            <Welcome onStart={() => go("name")} />
          ) : (
            // Enter in a field moves on: to the next field when the key reads "next" and there is
            // one, else it continues. Handled here rather than by submitting the form, so the
            // step can change inside the key press (keeping the phone's keyboard up).
            <form
              noValidate
              onSubmit={(e) => e.preventDefault()}
              onKeyDown={(e) => {
                const field = e.target as HTMLElement;
                if (e.key !== "Enter" || e.defaultPrevented || !(field instanceof HTMLInputElement)) return;
                e.preventDefault();
                if (field.enterKeyHint === "next") {
                  const fields = [...e.currentTarget.querySelectorAll<HTMLInputElement>("input:not([disabled])")];
                  const after = fields[fields.indexOf(field) + 1];
                  if (after) {
                    after.focus();
                    return;
                  }
                }
                next();
              }}
              className="flex flex-1 flex-col pt-4 pb-8"
            >
              {content}
            </form>
          )}
        </div>

        {action ? (
          <footer
            className="sticky bottom-0 z-20 -mx-gutter mt-auto bg-bg/92 px-gutter pt-3 pb-[max(12px,var(--safe-bottom))] backdrop-blur-xl"
            style={keyboard ? { transform: `translateY(-${keyboard}px)`, paddingBottom: 12 } : undefined}
          >
            {action}
          </footer>
        ) : null}
      </div>
    </Screen>
  );
}

/** How far through the flow: one bar whose length never changes. */
function Progress({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  return (
    <div
      role="progressbar"
      aria-label="Setup progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className="h-1 flex-1 overflow-hidden rounded-full bg-border"
    >
      <div
        className="h-full w-full origin-left rounded-full bg-text transition-transform duration-300 ease-out motion-reduce:transition-none"
        style={{ transform: `scaleX(${Math.max(0.04, value)})` }}
      />
    </div>
  );
}

function StepTitle({ title, id, lead }: { title: ReactNode; id?: string; lead?: ReactNode }) {
  return (
    <div className="mb-8">
      <h1 id={id} tabIndex={-1} className="font-display display-tight text-balance text-30 min-[360px]:text-44 text-text outline-none">
        {title}
      </h1>
      {lead ? <p className="mt-3 text-15 text-text-2">{lead}</p> : null}
    </div>
  );
}

type StepProps = {
  d: OnboardingDraft;
  patch: (p: Partial<OnboardingDraft>) => void;
  errors?: DraftErrors;
};

// ───────────────────────────── welcome ─────────────────────────────

function Welcome({ onStart }: { onStart: () => void }) {
  return (
    <div
      data-theme="dark"
      className="relative isolate -mx-gutter flex flex-1 flex-col justify-end overflow-hidden bg-bg px-gutter text-center text-text lg:mx-0 lg:my-10 lg:max-h-[800px] lg:rounded-card"
    >
      <MovementPhoto photo={PHOTOS["suitcase-carry"]} eager className="absolute inset-x-0 top-0 -z-10 h-4/5 w-full" />
      <div className="absolute inset-0 -z-10 bg-linear-to-t from-bg from-22% via-bg/75 via-42% to-transparent to-65%" />
      <h1
        tabIndex={-1}
        className="mx-auto max-w-sm font-display display-tight text-balance text-30 text-text outline-none min-[360px]:text-44"
      >
        Train for the body you want today, and need at 80.
      </h1>
      <div className="mt-4">
        <PillarNames />
      </div>
      <div className="flex w-full flex-col items-center gap-2 pt-6 pb-[max(20px,var(--safe-bottom))]">
        <Button variant="ember" size="lg" block onClick={onStart}>
          Get started
        </Button>
        <Link
          href="/login"
          className="flex min-h-11 items-center rounded-control px-3 text-15 text-text-2 underline-offset-4 hover:text-text hover:underline"
        >
          I already have an account
        </Link>
      </div>
    </div>
  );
}

// ───────────────────────────── name, about you ─────────────────────────────

function NameStep({ d, patch, errors = {} }: StepProps) {
  return (
    <>
      <StepTitle title="What should we call you?" />
      <TextField
        label="Name"
        hideLabel
        value={d.name}
        onChange={(e) => patch({ name: e.target.value })}
        autoComplete="given-name"
        autoCapitalize="words"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="next"
        placeholder="First name"
        inputClassName="text-22"
        maxLength={60}
        error={errors.name}
      />
    </>
  );
}

function AboutStep({ d, patch, errors = {} }: StepProps) {
  const standardsId = useId();
  const name = d.name.trim();
  /** Enter from the weight goes to the standards until they are chosen (the form does the rest). */
  function onWeightEnter(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter" || d.sex) return;
    const first = document.getElementById(standardsId)?.querySelector<HTMLElement>('[role="radio"]');
    if (!first) return;
    e.preventDefault();
    first.focus();
  }
  return (
    <>
      <StepTitle title={name ? `Nice to meet you, ${name}.` : "About you"} lead="For your starting loads and fair comparisons." />
      <div className="flex flex-col gap-6">
        <NumberField
          label="Age"
          value={d.age}
          onValueChange={(v) => patch({ age: v })}
          integer
          min={0}
          max={120}
          unit="years"
          enterKeyHint="next"
          error={errors.age}
        />
        <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] items-end gap-3">
          <NumberField
            label="Weight"
            value={d.weight}
            onValueChange={(v) => patch({ weight: v })}
            min={0}
            max={1000}
            maxDecimals={1}
            unit={d.massUnit}
            enterKeyHint={d.sex ? "done" : "next"}
            onKeyDown={onWeightEnter}
            error={errors.weight}
          />
          <div className="min-w-0 pb-0.5">
            <SegmentedControl
              label="Weight in"
              value={d.massUnit}
              options={[
                { value: "lb", label: "lb" },
                { value: "kg", label: "kg" },
              ]}
              onValueChange={(v) => patch(massUnitPatch(v))}
            />
          </div>
        </div>
        <div>
          <span className="mb-2 block text-15 font-medium text-text">Compare me with</span>
          <BigPicker
            id={standardsId}
            label="Compare me with"
            options={["female", "male"] as const}
            labels={{ female: "Women's standards", male: "Men's standards" }}
            value={d.sex}
            onChange={(v) => patch({ sex: v })}
            className="grid-cols-2"
            textClassName="font-sans text-15 font-medium"
          />
          {errors.sex ? (
            <p role="alert" className="mt-1 text-13 text-danger-ink">
              {errors.sex}
            </p>
          ) : null}
        </div>
      </div>
    </>
  );
}

// ───────────────────────────── experience, goal, schedule ─────────────────────────────

const EXPERIENCE: Array<{ value: ExperienceLevel; title: string; description: string }> = [
  {
    value: "beginner",
    title: "Beginner",
    description: "New to lifting, or back after a long break.",
  },
  {
    value: "intermediate",
    title: "Intermediate",
    description: "A year or more of regular training.",
  },
  {
    value: "advanced",
    title: "Advanced",
    description: "Several years of structured training.",
  },
];

function ExperienceStep({ d, patch, errors = {}, onChoose }: StepProps & { onChoose: (v: ExperienceLevel) => void }) {
  const titleId = useId();
  return (
    <>
      <StepTitle id={titleId} title="How much have you trained?" />
      <ChoiceList
        label="Experience"
        labelledBy={titleId}
        value={isAnswered(d, "experience") ? d.experience : null}
        onValueChange={(v) => patch({ experience: v })}
        onCommit={onChoose}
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
  {
    value: "hyrox",
    title: "HYROX",
    description: "Strength and metcons for the runs and the race stations.",
  },
];

function GoalChoices({ value, onChange, onCommit, labelledBy }: { value: TrainingGoal | null; onChange: (v: TrainingGoal) => void; onCommit?: (v: TrainingGoal) => void; labelledBy?: string }) {
  return <ChoiceList label="Goal" labelledBy={labelledBy} value={value} onValueChange={onChange} onCommit={onCommit} options={GOALS} />;
}

function GoalStep({ d, patch, onChoose }: StepProps & { onChoose: (v: TrainingGoal) => void }) {
  const titleId = useId();
  return (
    <>
      <StepTitle id={titleId} title="What are you training for?" />
      <GoalChoices
        labelledBy={titleId}
        value={isAnswered(d, "goal") ? d.goal : null}
        onChange={(v) => patch(goalPatch(d, v))}
        onCommit={onChoose}
      />
    </>
  );
}

/** What counts toward the score: tick the categories to track (the four pillars start ticked). */
function TrackStep({ d, patch, errors }: StepProps) {
  const titleId = useId();
  const on = trackedCategories(d);
  const toggle = (c: ScoreCategory) => patch({ track: SCORE_CATEGORIES.filter((x) => (x === c ? !on.includes(c) : on.includes(x))) });
  return (
    <>
      <StepTitle id={titleId} title="What do you want to track?" />
      <ul aria-labelledby={titleId} className="flex flex-col gap-2">
        {SCORE_CATEGORIES.map((c) => {
          const meta = PILLAR_META[c];
          const checked = on.includes(c);
          return (
            <li key={c}>
              <button
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => toggle(c)}
                className={cn(
                  "flex min-h-14 w-full items-center gap-3 rounded-card border px-4 py-2.5 text-left transition-colors",
                  checked ? "border-text bg-surface" : "border-border bg-surface active:bg-surface-2",
                )}
              >
                <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", meta.dot)} />
                <span className="min-w-0 flex-1">
                  <span className="block text-15 font-semibold text-text">{meta.name}</span>
                  <span className="block text-13 text-text-2">{TRACK_LINE[c]}</span>
                </span>
                <span
                  aria-hidden
                  className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border", checked ? "border-text bg-text text-bg" : "border-border-strong")}
                >
                  {checked ? <Check className="size-4" strokeWidth={3} /> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {errors?.track ? (
        <p role="alert" className="mt-3 text-13 text-danger-ink">
          {errors?.track}
        </p>
      ) : (
        <p className="mt-3 text-13 text-text-2">These make up your Credo Score. You can change them any time.</p>
      )}
    </>
  );
}

const TRACK_LINE: Record<ScoreCategory, string> = {
  strength: "Workouts and how strong you are",
  cardio: "Zone 2 and harder sessions",
  stability: "Warm-ups, core and mobility",
  nutrition: "Protein each day",
  sleep: "Hours slept",
  mind: "Meditation and journaling",
  steps: "Daily steps",
  alcohol: "Drinks, against a weekly limit",
};

/** The rep range, asked once: the goal's default is marked, the tap is the answer. */
function RepsStep({ d, patch, onChoose }: StepProps & { onChoose: (v: RepRangePreference) => void }) {
  const titleId = useId();
  const recommended = planPrefsOf(null, d.goal).repRange;
  return (
    <>
      <StepTitle id={titleId} title="What rep range do you prefer?" />
      <ChoiceList
        label="Rep range"
        labelledBy={titleId}
        value={isAnswered(d, "reps") ? draftPlanPrefs(d).repRange : null}
        onValueChange={(v) => patch({ repRange: v })}
        onCommit={onChoose}
        options={REP_RANGE_CHOICES.map((r) => ({
          value: r.value,
          title: `${r.title} reps`,
          // A word joiner after the dash keeps "8–12" on one line.
          description: `${r.line} Accessories ${accessoryRange(r.value).replace("–", "–\u2060")}.`,
          tag: r.value === recommended ? "For your goal" : undefined,
        }))}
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
    raceSessions: p.raceSessions,
    metconRunM: p.metconRunM,
  };
}

function ScheduleFields({ d, patch }: StepProps) {
  return (
    <PlanPreferencesForm
      sections={["schedule"]}
      value={draftPlanPrefs(d)}
      // Only what this form changes: emphasis and rep range keep following the goal until chosen.
      onChange={(p) => patch({ daysPerWeek: p.daysPerWeek, sessionMinutes: p.sessionMinutes, split: p.split })}
    />
  );
}

function ScheduleStep(props: StepProps) {
  return (
    <>
      <StepTitle title="How much time do you have?" />
      <ScheduleFields {...props} />
    </>
  );
}

function BigPicker<V extends string | number>({
  id,
  label,
  options,
  labels,
  value,
  onChange,
  onCommit,
  className,
  textClassName,
}: {
  id?: string;
  label: string;
  options: readonly V[];
  labels?: Partial<Record<V, string>>;
  value: V | null;
  onChange: (v: V) => void;
  onCommit?: (v: V) => void;
  className?: string;
  textClassName?: string;
}) {
  return (
    <div id={id} role="radiogroup" aria-label={label} className={cn("grid grid-cols-5 gap-2", className)}>
      {options.map((o) => {
        const selected = o === value;
        return (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => {
              onChange(o);
              onCommit?.(o);
            }}
            className={cn(
              "flex h-14 items-center justify-center rounded-card border font-mono text-22 transition-[background-color,border-color,color,transform] duration-150 active:scale-95",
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
  ski_erg: "Ski erg",
  sled: "Sled",
};

const PRESETS: Array<{ value: EquipmentPreset; title: string; description: string }> = [
  {
    value: "full_gym",
    title: "Full gym",
    description: "Barbells, racks, dumbbells, cables and machines.",
  },
  {
    value: "race_gym",
    title: "Full gym + race kit",
    description: "A full gym with a sled, a ski erg and a rower.",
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

/** Where you train: a preset, and the exact equipment once asked for. */
function EquipmentFields({
  d,
  patch,
  errors = {},
  exact,
  onExact,
  answered,
  onChoose,
  labelledBy,
}: StepProps & { exact: boolean; onExact: () => void; answered: boolean; onChoose?: (v: EquipmentPreset) => void; labelledBy?: string }) {
  const choices = ALL_EQUIPMENT.filter((e) => e !== "bodyweight");
  const setPreset = (v: EquipmentPreset) => patch({ equipmentPreset: v, equipment: [...EQUIPMENT_PRESETS[v]] });
  return (
    <>
      <ChoiceList
        label="Equipment preset"
        labelledBy={labelledBy}
        value={answered || exact ? d.equipmentPreset : null}
        onValueChange={setPreset}
        // With the exact list open, a preset only refills it; Continue moves on.
        onCommit={exact ? undefined : onChoose}
        options={PRESETS.filter((p) => p.value !== "race_gym" || d.goal === "hyrox" || d.equipmentPreset === "race_gym")}
      />
      {exact ? (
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
      ) : (
        <Button variant="ghost" size="sm" className="mt-3 -ml-3.5 self-start" onClick={onExact}>
          Choose exact equipment
        </Button>
      )}
    </>
  );
}

function EquipmentStep(props: StepProps & { exact: boolean; onExact: () => void; onChoose: (v: EquipmentPreset) => void }) {
  const titleId = useId();
  return (
    <>
      <StepTitle id={titleId} title="Where do you train?" />
      <EquipmentFields {...props} labelledBy={titleId} answered={isAnswered(props.d, "equipment")} />
    </>
  );
}

function sameEquipment(a: readonly Equipment[], b: readonly Equipment[]): boolean {
  const x = a.filter((e) => e !== "bodyweight");
  const y = b.filter((e) => e !== "bodyweight");
  return x.length === y.length && x.every((e) => y.includes(e));
}

function placeLabel(d: OnboardingDraft): string {
  if (!sameEquipment(d.equipment, EQUIPMENT_PRESETS[d.equipmentPreset])) return "Your equipment";
  return PRESETS.find((p) => p.value === d.equipmentPreset)?.title ?? "Your equipment";
}

// ───────────────────────────── known lifts ─────────────────────────────

function LiftsStep({ d, patch, errors = {} }: StepProps) {
  return (
    <>
      <StepTitle title="Know your numbers?" lead="Optional. A recent set of 12 reps or fewer." />
      <div className="flex flex-col divide-y divide-border rounded-card border border-border bg-surface px-4">
        {KNOWN_LIFTS.map((l, i) => {
          const v = d.lifts[l.id];
          const e1rm = liftE1rmKg(v, d.massUnit);
          const set = (p: Partial<typeof v>) =>
            patch({ lifts: { ...d.lifts, [l.id]: { ...v, ...p } } });
          const err = errors[`lift:${l.id}`];
          const last = i === KNOWN_LIFTS.length - 1;
          return (
            <fieldset key={l.id} className="py-4">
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
                  enterKeyHint="next"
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
                  enterKeyHint={last ? "done" : "next"}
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

type PlanSheet = null | "full" | "style" | "goal" | "schedule" | "place";

/**
 * The payoff: the week built from their answers. The answers it was built from sit on one line,
 * each changeable in one tap (a sheet over the plan, which rebuilds underneath), and how they
 * lift heads the week as a row that opens "How you lift".
 */
function PlanStep({ d, patch }: StepProps) {
  const [browsing, setBrowsing] = useState(d.plan !== "adaptive");
  const [sheet, setSheet] = useState<PlanSheet>(null);
  const [exact, setExact] = useState(() => !sameEquipment(d.equipment, EQUIPMENT_PRESETS[d.equipmentPreset]));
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
  const adaptive = d.plan === "adaptive";
  const style = liftingStyleParts(prefs, { goal: d.goal });
  const goalTitle = GOALS.find((g) => g.value === d.goal)?.title ?? "";
  const close = (o: boolean) => {
    if (!o) setSheet(null);
  };
  const done = (
    <Button variant="primary" size="lg" block onClick={() => setSheet(null)}>
      Done
    </Button>
  );

  return (
    <>
      <StepTitle title={name ? `${name}, your first week` : "Your first week"} />

      {adaptive ? (
        <div className="-mt-4 mb-6">
          <p className="label-caps text-text-2">Built from your answers</p>
          <ul className="-ml-1.5 flex flex-wrap items-center" aria-label="Built from your answers">
            <Answer label="Goal" value={goalTitle} onClick={() => setSheet("goal")} />
            <Answer label="Days a week" value={`${d.daysPerWeek} days`} onClick={() => setSheet("schedule")} />
            <Answer label="Session length" value={`${d.sessionMinutes} min`} onClick={() => setSheet("schedule")} />
            <Answer label="Where you train" value={placeLabel(d)} onClick={() => setSheet("place")} last />
          </ul>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-card border border-border bg-surface">
        {adaptive ? (
          <ListRow
            title="How you lift"
            description={<span className="line-clamp-2">{style.join(" · ")}</span>}
            chevron
            onClick={() => setSheet("style")}
            className="border-b border-border"
          />
        ) : (
          <div className="border-b border-border px-4 py-3.5">
            <p className="text-15 font-medium text-text">{program.name}</p>
            <p className="text-13 text-text-2">{program.days.length} sessions a week · from the library</p>
          </div>
        )}
        <ol aria-label="Sessions this week" className="divide-y divide-border">
          {program.days.map((day, i) => {
            const minutes = estimateDurationMin(day.exercises);
            const primer = day.exercises.filter((e) => MCGILL.has(e.exerciseId));
            const main =
              primer.length === 3
                ? day.exercises.filter((e) => !MCGILL.has(e.exerciseId))
                : day.exercises;
            return (
              <li
                key={`${i}-${day.label}`}
                className="px-4 py-3.5 motion-safe:animate-rise"
                style={{ animationDelay: `${60 + i * 60}ms` }}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-15 font-semibold text-text">
                    <span className="mr-2 font-mono text-13 text-text-3">D{i + 1}</span>
                    {day.label}
                  </span>
                  <span className="shrink-0 font-mono text-13 text-text-2">~{minutes} min</span>
                </div>
                <p className="mt-1 line-clamp-2 text-13 leading-5 text-text-2">
                  {primer.length === 3 ? "McGill Big 3 · " : ""}
                  {main.map((e) => getExercise(e.exerciseId)?.name ?? e.exerciseId).join(" · ")}
                </p>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-2">
        {report ? <QuietButton onClick={() => setSheet("full")}>See the full plan</QuietButton> : null}
        {browsing ? null : (
          <QuietButton onClick={() => setBrowsing(true)}>Or pick a program from the library</QuietButton>
        )}
      </div>

      {browsing ? (
        <div className="mt-6">
          <ChoiceList
            label="Plan"
            value={d.plan}
            onValueChange={(v) => patch({ plan: v })}
            options={[
              {
                value: "adaptive",
                title: "Your adaptive plan",
                tag: "Recommended",
                description: "Built from your answers. Adapts every session.",
              },
              ...PROGRAM_TEMPLATES.map((t) => ({
                value: t.id,
                title: t.name,
                description: t.summary,
                meta: `${t.daysPerWeek} days a week · ${t.difficulty}`,
              })),
            ]}
          />
        </div>
      ) : null}

      <Sheet open={sheet === "full" && report !== null} onOpenChange={close} title={program.name}>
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
        ) : null}
      </Sheet>
      <Sheet open={sheet === "style"} onOpenChange={close} title="How you lift" footer={done}>
        <PlanPreferencesForm
          sections={["split", "style"]}
          compact
          goal={d.goal}
          value={prefs}
          onChange={(p) => patch(prefsToDraft(p))}
        />
      </Sheet>
      <Sheet open={sheet === "goal"} onOpenChange={close} title="Goal">
        <GoalChoices
          value={d.goal}
          onChange={(v) => patch(goalPatch(d, v))}
          onCommit={() => window.setTimeout(() => setSheet(null), CHOICE_BEAT_MS)}
        />
      </Sheet>
      <Sheet open={sheet === "schedule"} onOpenChange={close} title="Time" footer={done}>
        <ScheduleFields d={d} patch={patch} />
      </Sheet>
      <Sheet open={sheet === "place"} onOpenChange={close} title="Where you train" footer={done}>
        <div className="flex flex-col">
          <EquipmentFields d={d} patch={patch} exact={exact} onExact={() => setExact(true)} answered />
        </div>
      </Sheet>
    </>
  );
}

/** One answer on the "built from" line: its value, tappable to change it. */
function Answer({ label, value, onClick, last }: { label: string; value: string; onClick: () => void; last?: boolean }) {
  return (
    <li className="flex items-center">
      <button
        type="button"
        onClick={onClick}
        aria-label={`${label}: ${value}. Change`}
        className="flex min-h-11 items-center rounded-control px-1.5 text-15 font-medium text-text underline decoration-text-3 decoration-dotted underline-offset-[5px] transition-colors hover:decoration-text"
      >
        {value}
      </button>
      {last ? null : (
        <span aria-hidden className="text-text-3">
          ·
        </span>
      )}
    </li>
  );
}

function QuietButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button variant="ghost" size="sm" className="-ml-3.5" onClick={onClick}>
      {children}
    </Button>
  );
}
