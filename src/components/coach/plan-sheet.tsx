"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Heart, RefreshCw, TriangleAlert } from "lucide-react";
import { CredoMark } from "@/components/app/credo-mark";
import { UpgradePrompt, refreshBillingStatus, useCan } from "@/components/billing";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { TextArea } from "@/components/ui/text-area";
import { toast } from "@/components/ui/toast";
import { useUserData } from "@/data/hooks";
import { put, updateProgramState } from "@/data/repo";
import {
  EQUIPMENT_PRESETS,
  FAVORITE_RATIONALE,
  avoidedIds,
  estimateDurationMin,
  favoriteIds,
  getExercise,
  type Equipment,
  type Program,
  type ProgramExercise,
} from "@/domain";
import {
  PLAN_FOCUS_LABEL,
  buildCoachContext,
  focusForGoal,
  type PlanFocus,
  type PlanRequest,
} from "@/domain/coach";
import { cn } from "@/lib/cn";
import { requestPlan, type PlanResponse } from "./api";

type Days = PlanRequest["daysPerWeek"];
type Minutes = PlanRequest["sessionMinutes"];

const DAY_OPTIONS = ([2, 3, 4, 5, 6] as const).map((d) => ({ value: String(d), label: String(d) }));
const MINUTE_OPTIONS = ([30, 45, 60, 75, 90] as const).map((m) => ({
  value: String(m),
  label: `${m}`,
}));
const FOCUS_OPTIONS = (["longevity", "strength", "hypertrophy", "general"] as const).map((f) => ({
  value: f,
  label: f === "general" ? "General" : PLAN_FOCUS_LABEL[f],
}));
const PRESETS: Record<string, { label: string; equipment: readonly Equipment[] }> = {
  "preset:full_gym": { label: "Full gym", equipment: EQUIPMENT_PRESETS.full_gym },
  "preset:dumbbells_home": {
    label: "Dumbbells at home",
    equipment: EQUIPMENT_PRESETS.dumbbells_home,
  },
  "preset:bodyweight_only": {
    label: "Bodyweight only",
    equipment: EQUIPMENT_PRESETS.bodyweight_only,
  },
};

/** "3 × 8–10", "2 × 30 s", "3 × 40 m". */
export function prescription(
  e: Pick<ProgramExercise, "exerciseId" | "sets" | "repMin" | "repMax">,
): string {
  const tracking = getExercise(e.exerciseId)?.tracking;
  const range = e.repMin === e.repMax ? `${e.repMin}` : `${e.repMin}–${e.repMax}`;
  const unit = tracking === "duration" ? " s" : tracking === "carry" ? " m" : "";
  return `${e.sets} × ${range}${unit}`;
}

type Phase =
  | { step: "form"; error?: string | null }
  | { step: "locked" }
  | { step: "generating" }
  | { step: "preview"; result: Extract<PlanResponse, { ok: true }> };

export function PlanSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data } = useUserData();
  const router = useRouter();
  const prefs = data.preferences;
  const gyms = data.gymProfiles;

  const [days, setDays] = useState<Days>(3);
  const [minutes, setMinutes] = useState<Minutes>(60);
  const [focus, setFocus] = useState<PlanFocus>("longevity");
  const [gymKey, setGymKey] = useState<string>("preset:full_gym");
  const [notes, setNotes] = useState("");
  const [phase, setPhase] = useState<Phase>({ step: "form" });
  const canPlan = useCan("ai_plans");
  const [saving, setSaving] = useState<"active" | "save" | null>(null);
  const abort = useRef<AbortController | null>(null);

  // Prefill from preferences each time the sheet opens (derived during render, not in an effect;
  // later data changes must not wipe what the user picked).
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDays(prefs?.daysPerWeek ?? 3);
      setMinutes(prefs?.sessionMinutes ?? 60);
      setFocus(focusForGoal(data.profile?.goal));
      const active = gyms.find((g) => g.id === prefs?.activeGymProfileId) ?? gyms[0];
      setGymKey(active ? active.id : "preset:full_gym");
      setPhase({ step: "form" });
    }
  }

  useEffect(() => () => abort.current?.abort(), []);

  const equipment: Equipment[] = useMemo(() => {
    const gym = gyms.find((g) => g.id === gymKey);
    return [...(gym ? gym.equipment : (PRESETS[gymKey]?.equipment ?? EQUIPMENT_PRESETS.full_gym))];
  }, [gymKey, gyms]);

  const gymOptions = [
    ...gyms.map((g) => ({ value: g.id, label: g.name || "My gym" })),
    ...Object.entries(PRESETS).map(([value, p]) => ({ value, label: p.label })),
  ];

  async function generate() {
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setPhase({ step: "generating" });
    const request: PlanRequest = {
      daysPerWeek: days,
      sessionMinutes: minutes,
      focus,
      equipment,
      notes: notes.trim().slice(0, 1000),
      experience: data.profile?.experience ?? "beginner",
      favorites: favoriteIds(data),
      avoided: avoidedIds(data),
    };
    const result = await requestPlan(
      request,
      data.profile ? buildCoachContext(data, Date.now()) : null,
      ac.signal,
    );
    if (ac.signal.aborted) return;
    if (result.ok) setPhase({ step: "preview", result });
    else if (result.code === "payment_required") {
      // AI plans are Pro: show the upgrade prompt, not an error; this device's plan was stale.
      setPhase({ step: "locked" });
      void refreshBillingStatus();
    } else setPhase({ step: "form", error: result.message });
  }

  async function save(makeActive: boolean) {
    if (phase.step !== "preview") return;
    setSaving(makeActive ? "active" : "save");
    try {
      const saved = await put("programs", phase.result.program);
      if (makeActive) {
        await updateProgramState({
          activeProgramId: saved.id,
          startedAt: Date.now(),
          week: 1,
          nextDayIndex: 0,
        });
      }
      toast({
        title: makeActive ? "Plan saved and active" : "Plan saved",
        description: makeActive ? "Today will start from its first day." : "Find it in Programs.",
        type: "success",
        action: { label: "Open", onClick: () => router.push(`/app/train/programs/${saved.id}`) },
      });
      onOpenChange(false);
    } catch {
      toast({ title: "Couldn't save the plan", type: "error" });
    } finally {
      setSaving(null);
    }
  }

  function close(next: boolean) {
    if (!next) abort.current?.abort();
    onOpenChange(next);
  }

  const locked = phase.step === "locked" || (!canPlan && phase.step === "form");
  const footer = locked ? null : phase.step === "form" ? (
    <Button variant="ember" size="lg" block onClick={() => void generate()}>
      Build my plan
    </Button>
  ) : phase.step === "generating" ? (
    <Button
      variant="secondary"
      size="lg"
      block
      onClick={() => {
        abort.current?.abort();
        setPhase({ step: "form" });
      }}
    >
      Cancel
    </Button>
  ) : (
    <>
      <Button
        variant="ember"
        size="lg"
        block
        loading={saving === "active"}
        disabled={saving !== null}
        onClick={() => void save(true)}
      >
        Save and make active
      </Button>
      <div className="grid grid-cols-2 gap-2 md:contents">
        <Button
          variant="secondary"
          size="lg"
          block
          loading={saving === "save"}
          disabled={saving !== null}
          onClick={() => void save(false)}
        >
          Save
        </Button>
        <Button
          variant="ghost"
          size="lg"
          block
          disabled={saving !== null}
          leadingIcon={<RefreshCw aria-hidden />}
          onClick={() => void generate()}
        >
          Regenerate
        </Button>
      </div>
    </>
  );

  return (
    <Sheet
      open={open}
      onOpenChange={close}
      title={phase.step === "preview" ? "Your plan" : "Build a plan"}
      description={
        phase.step === "form"
          ? "The coach designs a week around your schedule, gym and favourites."
          : undefined
      }
      dismissible={phase.step !== "generating"}
      footer={footer}
    >
      {locked ? (
        <UpgradePrompt
          feature="ai_plans"
          locked
          title="Plans built by the coach"
          description="A week designed around your days, gym, favourites and anything you tell it. Part of Pro; the library and your own programs stay free."
        />
      ) : phase.step === "form" ? (
        <div className="flex flex-col gap-6 pt-1">
          {phase.error ? (
            <p
              role="alert"
              className="rounded-control bg-danger-tint px-3.5 py-3 text-15 text-danger-ink"
            >
              {phase.error}
            </p>
          ) : null}
          <Field label="Days per week">
            <SegmentedControl
              label="Days per week"
              options={DAY_OPTIONS}
              value={String(days)}
              onValueChange={(v) => setDays(Number(v) as Days)}
            />
          </Field>
          <Field label="Minutes per session">
            <SegmentedControl
              label="Minutes per session"
              options={MINUTE_OPTIONS}
              value={String(minutes)}
              onValueChange={(v) => setMinutes(Number(v) as Minutes)}
            />
          </Field>
          <Field label="Focus">
            <SegmentedControl
              label="Focus"
              size="sm"
              options={FOCUS_OPTIONS}
              value={focus}
              onValueChange={(v) => setFocus(v)}
            />
          </Field>
          <Select
            label="Equipment"
            options={gymOptions}
            value={gymKey}
            onValueChange={(v) => v && setGymKey(v)}
          />
          <TextArea
            label="Anything else?"
            hint="Injuries to work around, things you love or hate, a goal date."
            value={notes}
            maxLength={1000}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
          />
        </div>
      ) : phase.step === "generating" ? (
        <Generating />
      ) : (
        <PlanPreview program={phase.result.program} notice={phase.result.notice} />
      )}
    </Sheet>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-13 font-medium text-text-2" aria-hidden>
        {label}
      </span>
      {children}
    </div>
  );
}

const STEPS = [
  "Reading your numbers",
  "Choosing exercises for your gym",
  "Balancing the week",
  "Checking it against Credo's rules",
];

function Generating() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setI((n) => Math.min(n + 1, STEPS.length - 1)), 2200);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div
      className="flex flex-col items-center gap-5 py-14 text-center"
      role="status"
      aria-live="polite"
    >
      <CredoMark size={56} className="motion-safe:animate-[spin_3s_linear_infinite]" />
      <div>
        <p className="font-display display-tight text-30 text-text">Designing your week</p>
        <p className="mt-2 text-15 text-text-2">{STEPS[i]}…</p>
      </div>
    </div>
  );
}

export function PlanPreview({ program, notice }: { program: Program; notice?: string | null }) {
  return (
    <div className="flex flex-col gap-5 pt-1">
      <div>
        <p className="label-caps text-text-3">
          {program.daysPerWeek} days a week
          {program.blockWeeks ? ` · deload after every ${program.blockWeeks} weeks` : ""}
        </p>
        <h3 className="mt-1.5 font-display display-tight text-30 text-text">{program.name}</h3>
        {program.summary ? <p className="mt-1.5 text-15 text-text-2">{program.summary}</p> : null}
      </div>
      {notice ? (
        <p className="flex gap-2.5 rounded-control bg-warning-tint px-3.5 py-3 text-13 text-warning-ink">
          <TriangleAlert aria-hidden className="mt-px size-4 shrink-0" />
          {notice}
        </p>
      ) : null}
      <ol className="flex flex-col gap-3">
        {program.days.map((day, i) => (
          <li key={day.id} className="rounded-card border border-border bg-surface">
            <div className="flex items-baseline justify-between gap-3 border-b border-border px-4 py-3">
              <h4 className="min-w-0 text-15 font-semibold text-text">
                {/^day\s*\d/i.test(day.label) ? null : (
                  <span className="mr-2 font-mono text-13 text-text-3">{i + 1}</span>
                )}
                {day.label}
              </h4>
              <span className="shrink-0 font-mono text-13 text-text-3">
                ~{estimateDurationMin(day.exercises)} min
              </span>
            </div>
            <ul className="divide-y divide-border">
              {day.exercises.map((e) => {
                const fav = e.rationale === FAVORITE_RATIONALE;
                return (
                  <li key={e.exerciseId} className="flex items-center gap-3 px-4 py-2.5">
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate text-15",
                        e.supersetGroup === "primer" ? "text-text-2" : "text-text",
                      )}
                    >
                      {getExercise(e.exerciseId)?.name ?? e.exerciseId}
                    </span>
                    {fav ? (
                      <Heart
                        aria-label="Favourite"
                        role="img"
                        className="size-3.5 shrink-0 fill-ember text-ember"
                      />
                    ) : null}
                    <span className="shrink-0 font-mono text-13 text-text-2">
                      {prescription(e)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
      {program.description ? <p className="text-13 text-text-3">{program.description}</p> : null}
    </div>
  );
}
