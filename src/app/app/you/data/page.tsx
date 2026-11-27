import type { Metadata } from "next";
import { Screen } from "@/components/app/screen";
import { DataScreen } from "@/components/you/data-screen";

export const metadata: Metadata = { title: "Data" };

export default function Page() {
  return (
    <Screen>
      <DataScreen />
    </Screen>
  );
}
