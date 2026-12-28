"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Sheet, useSheetLeave } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { Chip, ChipGroup } from "@/components/ui/chip";
import { toast } from "@/components/ui/toast";
import { useUserData } from "@/data/hooks";
import { defaultPreferences, newId, now, put, updatePreferences, updateProfile } from "@/data/repo";
import { EQUIPMENT_PRESETS, MUSCLE_GROUPS, exercisePreferences, favoriteIds, generateProgram, generateProgramWithReport, isLive, type AuditContext, type Equipment, type MuscleGroup, type Preferences, type TrainingGoal, auditContextFor, planPrefsOf, prefsForGoal, prefsPatch, type PlanPrefs } from "@/domain";
import { Field, PlanPreferencesForm } from "./plan-preferences-form";
import { PlanPreview } from "./plan-preview";
import { activateProgram, activeProgramOf, GOAL_LABEL } from "./program-store";

type Setup = Pick<Preferences, "variety" | "focusMuscles" | "excludeMuscles"> & {
  goal: TrainingGoal;
  /** A gym profile id, or a preset key. */
  where: string;
};

const PRESETS: Record<string, { label: string; equipment: readonly Equipment[] }> = {
  "preset:full_gym": { label: "Full gym", equipment: EQUIPMENT_PRESETS.full_gym },
  "preset:race_gym": { label: "Full gym + race kit", equipment: EQUIPMENT_PRESETS.race_gym },
  "preset:dumbbells_home": { label: "Dumbbells at home", equipment: EQUIPMENT_PRESETS.dumbbells_home },
  "preset:bodyweight_only": { label: "Bodyweight only", equipment: EQUIPMENT_PRESETS.bodyweight_only },
};

/**
 * "Build my plan": how you train (the shared preferences form), where and what to focus on, with
 * a live preview of the plan and its volume audit. Written to preferences on save. Favourites
 * win their slots and are marked.
 */
export function BuildPlanSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Build my plan">
      {open ? <Builder /> : null}
    </Sheet>
  );
}

function Builder() {
  const { data } = useUserData();
  const router = useRouter();
  const leave = useSheetLeave();
  const prefs = useMemo(() => data.preferences ?? { ...defaultPreferences(), updatedAt: 0 }, [data.preferences]);
  const gyms = data.gymProfiles.filter(isLive);
  const goal0 = data.profile?.goal ?? "general_fitness";
  const [plan, setPlan] = useState<PlanPrefs>(() => planPrefsOf(prefs, goal0));
  const [setup, setSetup] = useState<Setup>(() => ({
    variety: prefs.variety,
    focusMuscles: [...prefs.focusMuscles],
    excludeMuscles: [...prefs.excludeMuscles],
    goal: goal0,
    where: prefs.activeGymProfileId && gyms.some((g) => g.id === prefs.activeGymProfileId) ? prefs.activeGymProfileId : "preset:full_gym",
  }));
  const [t0] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Setup>(k: K, v: Setup[K]) => setSetup((f) => ({ ...f, [k]: v }));
  const equipment = PRESETS[setup.where]?.equipment ?? gyms.find((g) => g.id === setup.where)?.equipment ?? EQUIPMENT_PRESETS.full_gym;
  const active = activeProgramOf(data);
  const favs = useMemo(() => new Set(favoriteIds(data)), [data]);
  const experience = data.profile?.experience ?? "beginner";

  const inputs = useDeferredValue({ plan, setup, equipment });
  const report = useMemo(() => {
    const { plan: p, setup: s, equipment: eq } = inputs;
    return generateProgramWithReport(
      { experience, goal: s.goal, birthYear: data.profile?.birthYear },
      { ...prefsPatch(p), focusMuscles: s.focusMuscles, excludeMuscles: s.excludeMuscles, updatedAt: t0 },
      eq,
      { now: t0, id: "preview", exercisePrefs: exercisePreferences(data, t0) },
    );
  }, [inputs, experience, data, t0]);
  const ctx = useMemo<AuditContext>(
    () => ({
      ...auditContextFor({ ...data, preferences: { ...prefs, ...prefsPatch(inputs.plan), focusMuscles: inputs.setup.focusMuscles, excludeMuscles: inputs.setup.excludeMuscles } as Preferences }, t0, inputs.equipment),
      goal: inputs.setup.goal,
      emphasis: inputs.plan.emphasis,
    }),
    [data, prefs, inputs, t0],
  );

  async function save() {
    setSaving(true);
    try {
      const t = now();
      const gymId = PRESETS[setup.where] ? (prefs.activeGymProfileId ?? null) : setup.where;
      const saved = await updatePreferences({
        ...prefsPatch(plan),
        variety: setup.variety,
        focusMuscles: setup.focusMuscles,
        excludeMuscles: setup.excludeMuscles,
        activeGymProfileId: gymId,
      });
      if (data.profile && data.profile.goal !== setup.goal) await updateProfile({ goal: setup.goal });
      const id = newId();
      const program = generateProgram(
        { experience, goal: setup.goal, birthYear: data.profile?.birthYear },
        { ...saved, updatedAt: t },
        equipment,
        { now: t, id, exercisePrefs: exercisePreferences(data, t) },
      );
      const stored = await put("programs", program);
      await activateProgram(stored);
      toast({ title: "Your new plan is active", type: "success" });
      // Unmount before the route changes (see `useSheetLeave`).
      leave(() => router.push(`/app/train/programs/${encodeURIComponent(stored.id)}`));
    } catch {
      toast({ title: "Could not save the plan", type: "error" });
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <PlanPreferencesForm
        value={plan}
        onChange={setPlan}
        goal={setup.goal}
        extra={
          <div className="grid gap-4 sm:grid-cols-2">
            <Select<TrainingGoal>
              label="Goal"
              value={setup.goal}
              onValueChange={(v) => {
                setPlan((p) => prefsForGoal(p, setup.goal, v));
                set("goal", v);
              }}
              options={(Object.keys(GOAL_LABEL) as TrainingGoal[]).map((g) => ({ value: g, label: GOAL_LABEL[g] }))}
            />
            <Select
              label="Where you train"
              value={setup.where}
              onValueChange={(v) => set("where", v)}
              options={[...gyms.map((g) => ({ value: g.id, label: g.name })), ...Object.entries(PRESETS).filter(([value]) => value !== "preset:race_gym" || setup.goal === "hyrox" || setup.where === value).map(([value, p]) => ({ value, label: p.label }))]}
            />
          </div>
        }
        fineTuneExtra={
          <>
            <Field label="Variety" hint="How often accessories rotate: never, every 3 weeks, every 2 weeks.">
              <SegmentedControl
                label="Variety"
                value={setup.variety}
                onValueChange={(v) => set("variety", v as Setup["variety"])}
                options={[
                  { value: "low", label: "Low" },
                  { value: "medium", label: "Medium" },
                  { value: "high", label: "High" },
                ]}
              />
            </Field>
            <Field label="Focus (up to 2)">
              <ChipGroup label="Focus muscles" layout="scroll" multiple value={setup.focusMuscles} onValueChange={(v) => set("focusMuscles", (v as MuscleGroup[]).slice(-2))}>
                {MUSCLE_GROUPS.filter((m) => !setup.excludeMuscles.includes(m.id)).map((m) => (
                  <Chip key={m.id} value={m.id} tone="ember">
                    {m.label}
                  </Chip>
                ))}
              </ChipGroup>
            </Field>
            <Field label="Leave out" hint="For an injury or a muscle you train elsewhere.">
              <ChipGroup label="Excluded muscles" layout="scroll" multiple value={setup.excludeMuscles} onValueChange={(v) => set("excludeMuscles", v as MuscleGroup[])}>
                {MUSCLE_GROUPS.filter((m) => !setup.focusMuscles.includes(m.id)).map((m) => (
                  <Chip key={m.id} value={m.id} tone="danger">
                    {m.label}
                  </Chip>
                ))}
              </ChipGroup>
            </Field>
          </>
        }
      />

      <section aria-label="Plan preview" className="flex flex-col gap-4 border-t border-border pt-6">
        <div>
          <p className="label-caps text-text-2">Preview</p>
          <h3 className="mt-1 font-display display-tight text-30 text-text">{report.program.name}</h3>
        </div>
        <PlanPreview report={report} sessionMinutes={inputs.plan.sessionMinutes} ctx={ctx} custom={data.customExercises} favorites={favs} lifter={{ experience, emphasis: inputs.plan.emphasis }} prefs={prefsPatch(inputs.plan)} goal={inputs.setup.goal} />
      </section>
      {active ? <p className="text-13 text-text-2">This replaces {active.name} as your active plan. Your history stays.</p> : null}
      <div className="sticky bottom-0 -mx-1 bg-surface/95 px-1 pt-2 pb-1 backdrop-blur">
        <Button variant="ember" size="lg" block loading={saving} onClick={save}>
          Save and start this plan
        </Button>
      </div>
    </div>
  );
}
