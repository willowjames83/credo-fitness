import type { Metadata } from "next";
import { Screen } from "@/components/app/screen";
import { SessionScreen } from "@/components/workout/session-screen";

export const metadata: Metadata = { title: "Workout" };

export default function Page() {
  return (
    <Screen>
      <SessionScreen />
    </Screen>
  );
}
