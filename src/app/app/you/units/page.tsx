import type { Metadata } from "next";
import { Screen } from "@/components/app/screen";
import { UnitsScreen } from "@/components/you/units-form";

export const metadata: Metadata = { title: "Units and appearance" };

export default function Page() {
  return (
    <Screen>
      <UnitsScreen />
    </Screen>
  );
}
