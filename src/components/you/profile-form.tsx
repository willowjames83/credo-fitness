"use client";

import { useState } from "react";
import { NumberField, SegmentedControl, TextField, toast } from "@/components/ui";
import { RadioList } from "./radio-list";
import {
  cmToFtIn,
  currentBodyMassKg,
  currentProteinTargetG,
  displayMassValue,
  fromDisplayMass,
  ftInToCm,
  type ExperienceLevel,
  type Sex,
  type TrainingGoal,
  type UserData,
} from "@/domain";
import { EXPERIENCE_HINT, EXPERIENCE_LABEL, GOAL_LABEL } from "./labels";
import { patchProfile, setBodyweight } from "./settings-actions";
import { SettingsCard, SettingsScreen, SettingsSection } from "./settings-screen";

export function ProfileScreen() {
  return (
    <SettingsScreen
      title="Profile"
      description="Used for your targets, strength standards and starting loads."
    >
      {({ data, now }) => <ProfileForm data={data} now={now} />}
    </SettingsScreen>
  );
}

const MIN_AGE = 13;
const MAX_AGE = 100;

function ProfileForm({ data, now }: { data: UserData; now: number }) {
  const profile = data.profile;
  if (!profile) return null;
  const unit = profile.units.mass;
  const year = new Date(now).getFullYear();
  return (
    <>
      <SettingsSection title="About you">
        <SettingsCard>
          <NameField key={`name-${profile.name}`} data={data} initial={profile.name} />
          <BirthYearField
            key={`by-${profile.birthYear}`}
            data={data}
            initial={profile.birthYear}
            year={year}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection
        title="Comparison standards"
        note="Strength standards, VO₂ max norms and benchmark percentiles are published separately for men and women. Pick the set you want to be compared against. It also tunes your conservative starting loads."
      >
        <SegmentedControl<Sex>
          label="Comparison standards"
          value={profile.sex}
          onValueChange={(sex) => void patchProfile(data, { sex })}
          options={[
            { value: "male", label: "Male" },
            { value: "female", label: "Female" },
          ]}
        />
      </SettingsSection>

      <SettingsSection
        title="Body"
        note={
          <>
            Changing your weight also logs it in Body metrics for today. Your protein target follows
            it
            {data.preferences?.proteinTargetG ? " (you have set it manually, so it stays put)" : ""}
            .
          </>
        }
      >
        <SettingsCard>
          <HeightFields
            key={`h-${profile.heightCm}-${unit}`}
            data={data}
            heightCm={profile.heightCm ?? null}
            unit={unit}
          />
          <WeightField
            key={`w-${currentBodyMassKg(data, now)}-${unit}`}
            data={data}
            massKg={currentBodyMassKg(data, now)}
            unit={unit}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection
        title="Experience"
        note="Sets how heavy Credo starts you and which exercises a generated plan uses."
      >
        <RadioList<ExperienceLevel>
          label="Experience"
          value={profile.experience}
          onValueChange={(experience) => void patchProfile(data, { experience })}
          options={(Object.keys(EXPERIENCE_LABEL) as ExperienceLevel[]).map((value) => ({
            value,
            label: EXPERIENCE_LABEL[value],
            description: EXPERIENCE_HINT[value],
          }))}
        />
      </SettingsSection>

      <SettingsSection
        title="Goal"
        note="Shapes rep ranges and intensity in generated plans. Building muscle and getting stronger raise the protein target to 2.2 g per kg (1 g per lb); other goals use 1.8 g per kg."
      >
        <RadioList<TrainingGoal>
          label="Goal"
          value={profile.goal}
          onValueChange={(goal) => {
            const before = currentProteinTargetG(data, Date.now());
            void patchProfile(data, { goal }).then(() => {
              const after = currentProteinTargetG(
                { ...data, profile: { ...profile, goal } },
                Date.now(),
              );
              if (after !== before)
                toast({
                  title: "Goal updated",
                  description: `Protein target is now ${after} g a day.`,
                });
            });
          }}
          options={(Object.keys(GOAL_LABEL) as TrainingGoal[]).map((value) => ({
            value,
            label: GOAL_LABEL[value],
          }))}
        />
      </SettingsSection>
    </>
  );
}

function NameField({ data, initial }: { data: UserData; initial: string }) {
  const [name, setName] = useState(initial);
  const error = !name.trim() ? "Add a name. It's only shown to you." : undefined;
  return (
    <TextField
      label="Name"
      value={name}
      maxLength={40}
      autoComplete="given-name"
      error={error}
      onChange={(e) => setName(e.target.value)}
      onBlur={() => {
        if (!error && name.trim() !== initial) void patchProfile(data, { name: name.trim() });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

function BirthYearField({
  data,
  initial,
  year,
}: {
  data: UserData;
  initial: number;
  year: number;
}) {
  const [value, setValue] = useState<number | null>(initial);
  const min = year - MAX_AGE;
  const max = year - MIN_AGE;
  const valid = value !== null && value >= min && value <= max;
  return (
    <NumberField
      label="Birth year"
      integer
      value={value}
      onValueChange={setValue}
      hint={
        valid
          ? `${year - value} this year. Sets your max heart rate and age-group standards.`
          : undefined
      }
      error={!valid ? `Enter a year between ${min} and ${max}.` : undefined}
      onBlur={() => {
        if (valid && value !== initial) void patchProfile(data, { birthYear: value });
      }}
    />
  );
}

function HeightFields({
  data,
  heightCm,
  unit,
}: {
  data: UserData;
  heightCm: number | null;
  unit: "lb" | "kg";
}) {
  const initial = heightCm ? cmToFtIn(heightCm) : null;
  const [ft, setFt] = useState<number | null>(initial?.ft ?? null);
  const [inch, setInch] = useState<number | null>(initial?.in ?? null);
  const [cm, setCm] = useState<number | null>(heightCm ? Math.round(heightCm) : null);

  if (unit === "kg") {
    const valid = cm === null || (cm >= 100 && cm <= 250);
    return (
      <NumberField
        label="Height"
        unit="cm"
        integer
        value={cm}
        onValueChange={setCm}
        error={valid ? undefined : "Enter a height between 100 and 250 cm."}
        onBlur={() => {
          if (valid && cm !== null && cm !== Math.round(heightCm ?? 0))
            void patchProfile(data, { heightCm: cm });
        }}
      />
    );
  }
  const total = ft !== null ? ft * 12 + (inch ?? 0) : null;
  const valid = total === null || (total >= 39 && total <= 98 && (inch ?? 0) < 12);
  const commit = () => {
    if (!valid || ft === null) return;
    const next = ftInToCm(ft, inch ?? 0);
    if (Math.abs(next - (heightCm ?? 0)) > 0.5)
      void patchProfile(data, { heightCm: Math.round(next * 10) / 10 });
  };
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="sr-only">Height</legend>
      <div className="grid grid-cols-2 gap-3">
        <NumberField
          label="Height"
          unit="ft"
          integer
          value={ft}
          onValueChange={setFt}
          onBlur={commit}
        />
        <NumberField
          label="Inches"
          unit="in"
          integer
          value={inch}
          onValueChange={setInch}
          onBlur={commit}
        />
      </div>
      {!valid ? (
        <p className="text-13 text-danger-ink">Enter feet and inches, for example 5 ft 10 in.</p>
      ) : null}
    </fieldset>
  );
}

function WeightField({
  data,
  massKg,
  unit,
}: {
  data: UserData;
  massKg: number;
  unit: "lb" | "kg";
}) {
  const initial = massKg > 0 ? displayMassValue(massKg, unit) : null;
  const [value, setValue] = useState<number | null>(initial);
  const [lo, hi] = unit === "lb" ? [66, 660] : [30, 300];
  const valid = value !== null && value >= lo && value <= hi;
  return (
    <NumberField
      label="Current weight"
      unit={unit}
      maxDecimals={1}
      value={value}
      onValueChange={setValue}
      error={
        value !== null && !valid ? `Enter a weight between ${lo} and ${hi} ${unit}.` : undefined
      }
      onBlur={() => {
        if (!valid || value === initial) return;
        const kg = fromDisplayMass(value, unit);
        const before = currentProteinTargetG(data, Date.now());
        void setBodyweight(data, kg).then(() => {
          const after = currentProteinTargetG(
            {
              ...data,
              profile: data.profile ? { ...data.profile, massKg: kg, updatedAt: Date.now() } : null,
            },
            Date.now(),
          );
          toast({
            title: "Weight updated",
            description:
              after !== before
                ? `Protein target is now ${after} g a day.`
                : "Logged in Body metrics for today.",
          });
        });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}
