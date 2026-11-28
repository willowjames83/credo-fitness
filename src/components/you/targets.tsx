"use client";

import type { ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { Button, ListGroup, Select, Stepper, Switch } from "@/components/ui";
import { updatePreferences } from "@/data/repo";
import {
  ageFrom,
  currentBodyMassKg,
  formatMass,
  proteinGramsPerKg,
  proteinTargetG,
  proteinTargetSource,
  tanakaMaxHr,
  type UserData,
} from "@/domain";
import { perBodyweightLabel } from "@/components/protein/target-card";
import { GOAL_PHRASE } from "./labels";
import { SettingsCard, SettingsScreen, SettingsSection } from "./settings-screen";

export function TargetsScreen() {
  return (
    <SettingsScreen title="Targets">
      {({ data, now }) => <Targets data={data} now={now} />}
    </SettingsScreen>
  );
}

const REST_OPTIONS = [
  { value: "default", label: "Each exercise's default" },
  { value: "60", label: "1:00" },
  { value: "90", label: "1:30" },
  { value: "120", label: "2:00" },
  { value: "150", label: "2:30" },
  { value: "180", label: "3:00" },
  { value: "240", label: "4:00" },
];

function Suggested({ children, onReset }: { children: ReactNode; onReset?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="min-w-0 text-13 text-text-2">{children}</p>
      {onReset ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          leadingIcon={<RotateCcw />}
          onClick={onReset}
        >
          Reset
        </Button>
      ) : null}
    </div>
  );
}

function Targets({ data, now }: { data: UserData; now: number }) {
  const profile = data.profile;
  const prefs = data.preferences;
  if (!profile) return null;
  const unit = profile.units.mass;
  const massKg = currentBodyMassKg(data, now);
  const suggestedProtein = proteinTargetG(profile, null, massKg);
  const manualProtein = proteinTargetSource(prefs) === "manual";
  const protein = proteinTargetG(profile, prefs, massKg);
  const age = ageFrom(profile.birthYear, now);
  const predictedHr = tanakaMaxHr(age);
  const hrOverride = prefs?.maxHrOverride && prefs.maxHrOverride > 0 ? prefs.maxHrOverride : null;
  const zone2 = prefs?.zone2TargetMinPerWeek ?? 150;

  return (
    <>
      <SettingsSection title="Protein">
        <SettingsCard>
          <Stepper
            label="Daily protein target"
            value={protein || null}
            onValueChange={(v) => void updatePreferences({ proteinTargetG: v })}
            step={5}
            min={40}
            max={400}
            unit="g"
            size="lg"
            integer
          />
          <Suggested
            onReset={
              manualProtein ? () => void updatePreferences({ proteinTargetG: null }) : undefined
            }
          >
            {manualProtein ? (
              <>
                Set manually. Suggested:{" "}
                <span className="font-mono text-text tabular-nums">{suggestedProtein} g</span>
              </>
            ) : (
              <>
                Suggested: {perBodyweightLabel(proteinGramsPerKg(profile.goal), unit)} for{" "}
                {GOAL_PHRASE[profile.goal]} at {formatMass(massKg, unit)}. Follows your weight.
              </>
            )}
          </Suggested>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Cardio">
        <SettingsCard>
          <Stepper
            label="Zone 2 per week"
            value={zone2}
            onValueChange={(v) => void updatePreferences({ zone2TargetMinPerWeek: v })}
            step={10}
            min={30}
            max={600}
            unit="min"
            integer
          />
          <Stepper
            label="Max heart rate"
            value={hrOverride ?? predictedHr}
            onValueChange={(v) =>
              void updatePreferences({ maxHrOverride: v === predictedHr ? null : v })
            }
            step={1}
            min={120}
            max={230}
            unit="bpm"
            integer
          />
          <Suggested
            onReset={hrOverride ? () => void updatePreferences({ maxHrOverride: null }) : undefined}
          >
            {hrOverride ? (
              <>
                Measured. Age-predicted:{" "}
                <span className="font-mono text-text tabular-nums">{predictedHr} bpm</span>
              </>
            ) : (
              <>Predicted for age {age}. Set it if you have measured yours.</>
            )}
          </Suggested>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Workouts">
        <ListGroup>
          <div className="px-4">
            <Switch
              checked={prefs?.autoStartRestTimer ?? true}
              onCheckedChange={(v) => void updatePreferences({ autoStartRestTimer: v })}
              label="Start rest timer automatically"
            />
          </div>
          <div className="px-4 py-3">
            <Select
              label="Rest between sets"
              value={prefs?.defaultRestS ? String(prefs.defaultRestS) : "default"}
              onValueChange={(v) =>
                void updatePreferences({ defaultRestS: v === "default" ? null : Number(v) })
              }
              options={REST_OPTIONS}
            />
          </div>
          <div className="px-4">
            <Switch
              checked={prefs?.warmupBeforeWorkout ?? true}
              onCheckedChange={(v) => void updatePreferences({ warmupBeforeWorkout: v })}
              label="Warm up before workouts"
            />
          </div>
        </ListGroup>
      </SettingsSection>
    </>
  );
}
