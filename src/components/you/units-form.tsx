"use client";

import { SegmentedControl } from "@/components/ui";
import { useTheme } from "@/components/providers/theme-provider";
import {
  formatDistance,
  formatMass,
  type DistanceUnit,
  type MassUnit,
  type UserData,
} from "@/domain";
import type { ThemePreference } from "@/lib/theme";
import { patchProfile } from "./settings-actions";
import { SettingsScreen, SettingsSection } from "./settings-screen";

export function UnitsScreen() {
  return (
    <SettingsScreen title="Units and appearance">
      {({ data }) => <UnitsForm data={data} />}
    </SettingsScreen>
  );
}

function UnitsForm({ data }: { data: UserData }) {
  const { preference, setPreference } = useTheme();
  const profile = data.profile;
  if (!profile) return null;
  const { mass, distance } = profile.units;

  return (
    <>
      <SettingsSection
        title="Weight"
        note={`Loads, bodyweight and plates. 100 kg shows as ${formatMass(100, mass)}. Everything is stored in kilograms, so switching never loses precision.`}
      >
        <SegmentedControl<MassUnit>
          label="Weight unit"
          value={mass}
          onValueChange={(m) => void patchProfile(data, { units: { mass: m, distance } })}
          options={[
            { value: "lb", label: "Pounds (lb)" },
            { value: "kg", label: "Kilograms (kg)" },
          ]}
        />
      </SettingsSection>

      <SettingsSection
        title="Distance"
        note={`Cardio distance and pace. 5 km shows as ${formatDistance(5000, distance)}.`}
      >
        <SegmentedControl<DistanceUnit>
          label="Distance unit"
          value={distance}
          onValueChange={(d) => void patchProfile(data, { units: { mass, distance: d } })}
          options={[
            { value: "mi", label: "Miles (mi)" },
            { value: "km", label: "Kilometres (km)" },
          ]}
        />
      </SettingsSection>

      <SettingsSection
        title="Appearance"
        note="System follows your device's light or dark setting. Saved on this device."
      >
        <SegmentedControl<ThemePreference>
          label="Appearance"
          value={preference}
          onValueChange={setPreference}
          options={[
            { value: "system", label: "System" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
        />
      </SettingsSection>
    </>
  );
}
