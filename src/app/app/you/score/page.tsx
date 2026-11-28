import type { Metadata } from "next";
import { Screen } from "@/components/app/screen";
import { ScoreSettingsScreen } from "@/components/you/score-settings";

export const metadata: Metadata = { title: "What counts" };

export default function Page() {
  return (
    <Screen>
      <ScoreSettingsScreen />
    </Screen>
  );
}
