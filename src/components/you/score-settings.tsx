"use client";

import { SegmentedControl, Stepper, Switch } from "@/components/ui";
import { PILLAR_META } from "@/components/progress/pillar-meta";
import { updatePreferences } from "@/data/repo";
import { cn } from "@/lib/cn";
import {
  CORE_PILLARS,
  EXTRA_CATEGORIES,
  SLEEP_RANGE_H,
  alcoholWeeklyLimit,
  categoryShares,
  enabledCategories,
  importanceWhenOn,
  mindDaysTarget,
  scoringOf,
  setImportance,
  sharePercents,
  stepsTarget,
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
 * You · What counts: which categories make up the Credo Score and how much each matters. A
 * category that is off stays out of the score and off Today; what was logged for it is kept.
 */
export function ScoreSettingsScreen() {
  return (
    <SettingsScreen title="What counts" description="Choose what your Credo Score is made of, and how much each part matters.">
      {({ data }) => <ScoreSettings data={data} />}
    </SettingsScreen>
  );
}

function ScoreSettings({ data }: { data: UserData }) {
  const prefs = data.preferences;
  const importance = scoringOf(prefs);
  const enabled = enabledCategories(importance);
  const percents = sharePercents(categoryShares(importance));
  const set = (c: ScoreCategory, level: Importance) => void updatePreferences(setImportance(prefs, c, level));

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
            {c === "steps" ? (
              <Stepper label="Daily step target" value={stepsTarget(prefs)} onValueChange={(v) => void updatePreferences({ stepsTarget: v })} step={500} min={2000} max={30000} unit="steps" integer format={(v) => v.toLocaleString("en-US")} />
            ) : null}
            {c === "alcohol" ? (
              <Stepper label="Weekly limit" value={alcoholWeeklyLimit(prefs)} onValueChange={(v) => void updatePreferences({ alcoholWeeklyLimit: v })} step={1} min={0} max={21} unit="drinks a week" integer />
            ) : null}
            {c === "mind" ? (
              <Stepper label="Days a week" value={mindDaysTarget(prefs)} onValueChange={(v) => void updatePreferences({ mindDaysTarget: v })} step={1} min={1} max={7} unit="days" integer />
            ) : null}
            {c === "sleep" ? (
              <p className="text-13 text-text-2">
                Scored against {SLEEP_RANGE_H[0]}–{SLEEP_RANGE_H[1]} hours a night.
              </p>
            ) : null}
          </>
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
