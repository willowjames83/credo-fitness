"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Heart } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Chip, ChipGroup } from "@/components/ui/chip";
import { toast } from "@/components/ui/toast";
import { useUserData } from "@/data/hooks";
import { defaultPreferences, newId, now, put, updatePreferences, updateProfile } from "@/data/repo";
import {
  EQUIPMENT_PRESETS,
  FAVORITE_RATIONALE,
  MUSCLE_GROUPS,
  exercisePreferences,
  favoriteIds,
  generateProgram,
  isLive,
  type Equipment,
  type MuscleGroup,
  type Preferences,
  type TrainingGoal,
} from "@/domain";
import { ProgramDays } from "./program-days";
import { activateProgram, activeProgramOf, GOAL_LABEL } from "./program-store";

type Form = Pick<Preferences, "daysPerWeek" | "sessionMinutes" | "variety" | "enableSupersets" | "focusMuscles" | "excludeMuscles"> & {
  goal: TrainingGoal;
  /** A gym profile id, or a preset key. */
  where: string;
};

const PRESETS: Record<string, { label: string; equipment: readonly Equipment[] }> = {
  "preset:full_gym": { label: "Full gym", equipment: EQUIPMENT_PRESETS.full_gym },
  "preset:dumbbells_home": { label: "Dumbbells at home", equipment: EQUIPMENT_PRESETS.dumbbells_home },
  "preset:bodyweight_only": { label: "Bodyweight only", equipment: EQUIPMENT_PRESETS.bodyweight_only },
};

/**
 * "Build my plan": the adaptive generator with a short form (written to preferences) and a
 * preview before saving. Favourites win their slots and are marked.
 */
export function BuildPlanSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Build my plan" description="An adaptive plan from your schedule, equipment and favourites.">
      {open ? <Builder onDone={() => onOpenChange(false)} /> : null}
    </Sheet>
  );
}

function Builder({ onDone }: { onDone: () => void }) {
  const { data } = useUserData();
  const router = useRouter();
  const prefs = data.preferences ?? { ...defaultPreferences(), updatedAt: 0 };
  const gyms = data.gymProfiles.filter(isLive);
  const [form, setForm] = useState<Form>(() => ({
    daysPerWeek: prefs.daysPerWeek,
    sessionMinutes: prefs.sessionMinutes,
    variety: prefs.variety,
    enableSupersets: prefs.enableSupersets,
    focusMuscles: [...prefs.focusMuscles],
    excludeMuscles: [...prefs.excludeMuscles],
    goal: data.profile?.goal ?? "general_fitness",
    where: prefs.activeGymProfileId && gyms.some((g) => g.id === prefs.activeGymProfileId) ? prefs.activeGymProfileId : "preset:full_gym",
  }));
  const [step, setStep] = useState<"form" | "preview">("form");
  const [previewAt, setPreviewAt] = useState(0);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const equipment = PRESETS[form.where]?.equipment ?? gyms.find((g) => g.id === form.where)?.equipment ?? EQUIPMENT_PRESETS.full_gym;
  const active = activeProgramOf(data);
  const favs = useMemo(() => new Set(favoriteIds(data)), [data]);

  const preview = useMemo(() => {
    if (step !== "preview") return null;
    const t = previewAt;
    return generateProgram(
      { experience: data.profile?.experience ?? "beginner", goal: form.goal },
      { ...form, updatedAt: t },
      equipment,
      { now: t, id: "preview", exercisePrefs: exercisePreferences(data, t) },
    );
  }, [step, form, equipment, data, previewAt]);
  const favPicks = preview ? preview.days.flatMap((d) => d.exercises).filter((e) => e.rationale?.startsWith(FAVORITE_RATIONALE)).length : 0;

  async function save() {
    setSaving(true);
    try {
      const t = now();
      const gymId = PRESETS[form.where] ? (prefs.activeGymProfileId ?? null) : form.where;
      const saved = await updatePreferences({
        daysPerWeek: form.daysPerWeek,
        sessionMinutes: form.sessionMinutes,
        variety: form.variety,
        enableSupersets: form.enableSupersets,
        focusMuscles: form.focusMuscles,
        excludeMuscles: form.excludeMuscles,
        activeGymProfileId: gymId,
      });
      if (data.profile && data.profile.goal !== form.goal) await updateProfile({ goal: form.goal });
      const id = newId();
      const program = generateProgram(
        { experience: data.profile?.experience ?? "beginner", goal: form.goal },
        { ...saved, updatedAt: t },
        equipment,
        { now: t, id, exercisePrefs: exercisePreferences(data, t) },
      );
      const stored = await put("programs", program);
      await activateProgram(stored);
      toast({ title: "Your new plan is active", type: "success" });
      onDone();
      router.push(`/app/train/programs/${encodeURIComponent(stored.id)}`);
    } catch {
      toast({ title: "Could not save the plan", type: "error" });
      setSaving(false);
    }
  }

  if (step === "preview" && preview) {
    return (
      <div className="flex flex-col gap-5">
        <Button variant="ghost" size="sm" leadingIcon={<ArrowLeft />} onClick={() => setStep("form")} className="-ml-2 self-start">
          Change answers
        </Button>
        <div>
          <h3 className="font-display display-tight text-30 text-text">{preview.name}</h3>
          <p className="mt-1 text-15 text-text-2">{preview.summary}</p>
          {favPicks > 0 ? (
            <p className="mt-2 flex items-center gap-1.5 text-13 text-ember-ink">
              <Heart aria-hidden className="size-3.5 fill-ember text-ember" strokeWidth={0} />
              {favPicks} {favPicks === 1 ? "pick comes" : "picks come"} from your favourites
            </p>
          ) : null}
        </div>
        <ProgramDays program={preview} custom={data.customExercises} favorites={favs} />
        {active ? <p className="text-13 text-text-2">This replaces {active.name} as your active plan. Your history stays.</p> : null}
        <Button variant="ember" size="lg" block loading={saving} onClick={save}>
          Save and start this plan
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Field label="Days per week">
        <SegmentedControl
          label="Days per week"
          value={String(form.daysPerWeek)}
          onValueChange={(v) => set("daysPerWeek", Number(v) as Form["daysPerWeek"])}
          options={[2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: String(n) }))}
        />
      </Field>
      <Field label="Session length">
        <SegmentedControl
          label="Session length in minutes"
          value={String(form.sessionMinutes)}
          onValueChange={(v) => set("sessionMinutes", Number(v) as Form["sessionMinutes"])}
          options={[30, 45, 60, 75, 90].map((n) => ({ value: String(n), label: `${n}′` }))}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Select<TrainingGoal>
          label="Goal"
          value={form.goal}
          onValueChange={(v) => set("goal", v)}
          options={(Object.keys(GOAL_LABEL) as TrainingGoal[]).map((g) => ({ value: g, label: GOAL_LABEL[g] }))}
        />
        <Select
          label="Where you train"
          value={form.where}
          onValueChange={(v) => set("where", v)}
          options={[...gyms.map((g) => ({ value: g.id, label: g.name })), ...Object.entries(PRESETS).map(([value, p]) => ({ value, label: p.label }))]}
        />
      </div>
      <Field label="Variety" hint="How often accessories rotate: never, every 3 weeks, every 2 weeks.">
        <SegmentedControl
          label="Variety"
          value={form.variety}
          onValueChange={(v) => set("variety", v as Form["variety"])}
          options={[
            { value: "low", label: "Low" },
            { value: "medium", label: "Medium" },
            { value: "high", label: "High" },
          ]}
        />
      </Field>
      <Switch checked={form.enableSupersets} onCheckedChange={(v) => set("enableSupersets", v)} label="Supersets" description="Pair accessories back to back to save time." />
      <Field label="Focus (up to 2)">
        <ChipGroup label="Focus muscles" multiple value={form.focusMuscles} onValueChange={(v) => set("focusMuscles", (v as MuscleGroup[]).slice(-2))}>
          {MUSCLE_GROUPS.filter((m) => !form.excludeMuscles.includes(m.id)).map((m) => (
            <Chip key={m.id} value={m.id} tone="ember">
              {m.label}
            </Chip>
          ))}
        </ChipGroup>
      </Field>
      <Field label="Leave out" hint="For an injury or a muscle you train elsewhere.">
        <ChipGroup label="Excluded muscles" multiple value={form.excludeMuscles} onValueChange={(v) => set("excludeMuscles", v as MuscleGroup[])}>
          {MUSCLE_GROUPS.filter((m) => !form.focusMuscles.includes(m.id)).map((m) => (
            <Chip key={m.id} value={m.id} tone="danger">
              {m.label}
            </Chip>
          ))}
        </ChipGroup>
      </Field>
      <Button
        variant="primary"
        size="lg"
        block
        onClick={() => {
          setPreviewAt(Date.now());
          setStep("preview");
        }}
      >
        Preview plan
      </Button>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div>
        <p className="label-caps text-text-2">{label}</p>
        {hint ? <p className="mt-0.5 text-13 text-text-3">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}
