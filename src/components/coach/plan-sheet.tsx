"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { CredoMark } from "@/components/app/credo-mark";
import { UpgradePrompt, refreshBillingStatus, useCan } from "@/components/billing";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { TextArea } from "@/components/ui/text-area";
import { toast } from "@/components/ui/toast";
import { useUserData } from "@/data/hooks";
import { useNow } from "@/lib/app-hooks";
import { put, updateProgramState } from "@/data/repo";
import { EQUIPMENT_PRESETS, auditContextFor, avoidedIds, favoriteIds, planPrefsOf, type AuditContext, type Equipment, type PlanPrefs, type Program } from "@/domain";
import {
  FOCUS_GOAL,
  PLAN_FOCUS_LABEL,
  buildCoachContext,
  focusForGoal,
  type PlanFocus,
  type PlanRequest,
} from "@/domain/coach";
import { requestPlan, type PlanResponse } from "./api";
import { PlanPreferencesForm } from "@/components/programs/plan-preferences-form";
import { PlanPreview, reportForProgram } from "@/components/programs/plan-preview";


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

  const [plan, setPlan] = useState<PlanPrefs>(() => planPrefsOf(prefs, data.profile?.goal ?? "general_fitness"));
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
      setPlan(planPrefsOf(prefs, data.profile?.goal ?? "general_fitness"));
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

  const t0 = useNow(60 * 60_000);
  const previewCtx = useMemo<AuditContext>(
    () => ({
      ...auditContextFor(data, t0, [...equipment, "bodyweight"]),
      goal: FOCUS_GOAL[focus],
      emphasis: plan.emphasis,
      sessionMinutes: plan.sessionMinutes,
    }),
    [data, t0, equipment, focus, plan.emphasis, plan.sessionMinutes],
  );

  const gymOptions = [
    ...gyms.map((g) => ({ value: g.id, label: g.name || "My gym" })),
    ...Object.entries(PRESETS).map(([value, p]) => ({ value, label: p.label })),
  ];

  async function generate() {
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setPhase({ step: "generating" });
    const request: PlanRequest & { preferences: Pick<PlanPrefs, "split" | "emphasis" | "repRange" | "supersetStyle"> } = {
      daysPerWeek: plan.daysPerWeek,
      sessionMinutes: plan.sessionMinutes,
      preferences: { split: plan.split, emphasis: plan.emphasis, repRange: plan.repRange, supersetStyle: plan.supersetStyle },
      focus,
      equipment,
      notes: notes.trim().slice(0, 1000),
      experience: data.profile?.experience ?? "beginner",
      favorites: favoriteIds(data),
      avoided: avoidedIds(data),
    };
    const result = await requestPlan(
      request,
      data.profile ? buildCoachContext(data, Date.now(), { training: true }) : null,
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
          <PlanPreferencesForm value={plan} onChange={setPlan} />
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
        <AiPlanPreview program={phase.result.program} notice={phase.result.notice} ctx={previewCtx} />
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

/** The coach's plan: its name and notice, then the same preview as "Build my plan" (days, volume, audit). */
function AiPlanPreview({ program, notice, ctx }: { program: Program; notice?: string | null; ctx: AuditContext }) {
  const { data } = useUserData();
  const favs = useMemo(() => new Set(favoriteIds(data)), [data]);
  const report = useMemo(() => reportForProgram(program, ctx), [program, ctx]);
  return (
    <div className="flex flex-col gap-6 pt-1" data-testid="ai-plan-preview">
      <div>
        <h3 className="font-display display-tight text-30 text-text">{program.name}</h3>
        {program.summary ? <p className="mt-1.5 text-15 text-text-2">{program.summary}</p> : null}
      </div>
      {notice ? (
        <p className="flex gap-2.5 rounded-control bg-warning-tint px-3.5 py-3 text-13 text-warning-ink">
          <TriangleAlert aria-hidden className="mt-px size-4 shrink-0" />
          {notice}
        </p>
      ) : null}
      <PlanPreview
        report={report}
        sessionMinutes={ctx.sessionMinutes ?? 60}
        ctx={ctx}
        custom={data.customExercises}
        favorites={favs}
        lifter={{ experience: data.profile?.experience ?? "beginner", emphasis: ctx.emphasis ?? "balanced" }}
      />
      {program.description ? <p className="text-13 text-text-3">{program.description}</p> : null}
    </div>
  );
}
