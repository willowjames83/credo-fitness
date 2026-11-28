import type { Metadata } from "next";
import { Screen } from "@/components/app/screen";
import { GymsScreen } from "@/components/you/gyms";

export const metadata: Metadata = { title: "Gyms and equipment" };

export default function Page() {
  return (
    <Screen>
      <GymsScreen />
    </Screen>
  );
}
