"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { SegmentedControl, Stepper, Switch } from "@/components/ui";
import { useNow } from "@/lib/app-hooks";
import { PILLAR_META } from "@/components/progress/pillar-meta";
import { updatePreferences } from "@/data/repo";
import { cn } from "@/lib/cn";
import {
  CORE_PILLARS,
  EXTRA_CATEGORIES,
  alcoholWeeklyLimit,
  categoryGoals,
  categoryShares,
  enabledCategories,
  importanceWhenOn,
  mindDaysTarget,
  scoringOf,
  setImportance,
  sharePercents,
  sleepGoalH,
  stabilitySessionsTarget,
  stepsTarget,
  strengthSessionsTarget,
  type CategoryGoal,
  type Importance,
  type ScoreCategory,
  type UserData,
} from "@/domain";
import { SettingsScreen, SettingsSection } from "./settings-screen";

const LEVELS: Array<{ value: Exclude<Importance, "off">; label: string }> = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

/**
 * You · What counts: which categories make up the Credo Score, how much each matters, and each
 * one's goal (what success looks like). A category that is off stays out of the score and off
 * Today; what was logged for it is kept.
 */
export function ScoreSettingsScreen() {
  return (
    <SettingsScreen title="What counts" description="Choose what your Credo Score is made of, how much each part matters, and what success looks like for each.">
      {({ data }) => <ScoreSettings data={data} />}
    </SettingsScreen>
  );
}

/**
 * A category's goal: a stepper where the goal lives here, or the goal in words with a link where
 * it has another home (protein and Zone 2 sit with their suggestions on Targets).
 */
function Goal({ category, data, goal }: { category: ScoreCategory; data: UserData; goal: CategoryGoal }) {
  const prefs = data.preferences;
  const save = (patch: Parameters<typeof updatePreferences>[0]) => void updatePreferences(patch);
  switch (category) {
    case "strength":
      return <Stepper label="Goal: sessions a week" value={strengthSessionsTarget(data)} onValueChange={(v) => save({ strengthDaysTarget: v })} step={1} min={1} max={7} unit="a week" integer />;
    case "stability":
      return <Stepper label="Goal: mobility sessions a week" value={stabilitySessionsTarget(prefs)} onValueChange={(v) => save({ stabilitySessionsTarget: v })} step={1} min={1} max={7} unit="a week" integer />;
    case "sleep":
      return <Stepper label="Goal: hours a night" value={sleepGoalH(prefs)} onValueChange={(v) => save({ sleepTargetH: v })} step={0.5} min={5} max={10} unit="h" />;
    case "mind":
      return <Stepper label="Goal: days a week" value={mindDaysTarget(prefs)} onValueChange={(v) => save({ mindDaysTarget: v })} step={1} min={1} max={7} unit={mindDaysTarget(prefs) >= 7 ? "days (every day)" : "days"} integer />;
    case "steps":
      return <Stepper label="Goal: steps a day" value={stepsTarget(prefs)} onValueChange={(v) => save({ stepsTarget: v })} step={500} min={2000} max={30000} unit="steps" integer format={(v) => v.toLocaleString("en-US")} />;
    case "alcohol":
      return <Stepper label="Goal: weekly limit" value={alcoholWeeklyLimit(prefs)} onValueChange={(v) => save({ alcoholWeeklyLimit: v })} step={1} min={0} max={21} unit="drinks a week" integer />;
    case "cardio":
    case "nutrition":
      return (
        <Link href="/app/you/targets" className="-mx-1 flex min-h-11 items-center gap-2 rounded-control px-1 text-15" data-testid={`score-goal-${category}`}>
          <span className="min-w-0 flex-1 text-text-2">
            Goal: <span className="font-medium text-text">{goal.label}</span>
          </span>
          <span className="shrink-0 text-13 font-medium text-text-2">Change</span>
          <ChevronRight aria-hidden className="size-4 shrink-0 text-text-3" />
        </Link>
      );
  }
}

function ScoreSettings({ data }: { data: UserData }) {
  const prefs = data.preferences;
  const importance = scoringOf(prefs);
  const enabled = enabledCategories(importance);
  const percents = sharePercents(categoryShares(importance));
  const set = (c: ScoreCategory, level: Importance) => void updatePreferences(setImportance(prefs, c, level));
  const now = useNow();
  const goals = categoryGoals(data, now);

  const row = (c: ScoreCategory) => {
    const meta = PILLAR_META[c];
    const on = importance[c] !== "off";
    return (
      <li key={c} className="flex flex-col gap-3 px-4 py-3.5" data-testid={`score-category-${c}`}>
        <Switch
          checked={on}
          // A score always counts something: the last category on cannot be switched off.
          disabled={on && enabled.length === 1}
          onCheckedChange={(next) => set(c, next ? importanceWhenOn(c) : "off")}
          label={
            <span className="flex items-center gap-2">
              <span aria-hidden className={cn("size-2 shrink-0 rounded-full", meta.dot)} />
              {meta.name}
              {on ? (
                <span className="font-mono text-13 font-normal text-text-2" data-testid={`score-share-${c}`}>
                  {percents[c]}%
                </span>
              ) : null}
            </span>
          }
          description={meta.blurb}
        />
        {on ? (
          <>
            <SegmentedControl
              label={`${meta.name} importance`}
              size="sm"
              value={importance[c] as Exclude<Importance, "off">}
              onValueChange={(v) => set(c, v)}
              options={LEVELS}
            />
            <Goal category={c} data={data} goal={goals[c]} />
          </>
        ) : c === "nutrition" ? (
          // Its tab goes with it; what was logged stays one tap away.
          <Link href="/app/protein" className="-mx-1 flex min-h-11 items-center gap-2 rounded-control px-1 text-15 text-text-2">
            <span className="min-w-0 flex-1">Your protein log is kept</span>
            <span className="shrink-0 text-13 font-medium">Open</span>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-text-3" />
          </Link>
        ) : null}
      </li>
    );
  };

  return (
    <>
      <section aria-label="Your mix" className="flex flex-col gap-2">
        <div role="img" aria-label={`Your score is ${enabled.map((c) => `${percents[c]}% ${PILLAR_META[c].name}`).join(", ")}`} className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" data-testid="score-mix">
          {enabled.map((c) => (
            <span key={c} className={cn("h-full rounded-full", PILLAR_META[c].dot)} style={{ flexGrow: percents[c], flexBasis: 0 }} />
          ))}
        </div>
        <p className="text-13 text-text-2">
          {enabled.length} {enabled.length === 1 ? "category counts" : "categories count"}. Higher importance means a bigger share of the total.
        </p>
      </section>

      <SettingsSection title="Training and nutrition">
        <ul className="rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">{CORE_PILLARS.map(row)}</ul>
      </SettingsSection>

      <SettingsSection title="Daily check-ins" note="Each is one quick number a day, logged from Today. Switch one off and it leaves your score and Today; what you logged is kept.">
        <ul className="rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">{EXTRA_CATEGORIES.map(row)}</ul>
      </SettingsSection>
    </>
  );
}
