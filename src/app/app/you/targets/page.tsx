import type { Metadata } from "next";
import { Screen } from "@/components/app/screen";
import { TargetsScreen } from "@/components/you/targets";

export const metadata: Metadata = { title: "Targets" };

export default function Page() {
  return (
    <Screen>
      <TargetsScreen />
    </Screen>
  );
}
