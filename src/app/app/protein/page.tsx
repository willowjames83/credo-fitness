import type { Metadata } from "next";
import { Screen } from "@/components/app/screen";
import { ProteinScreen } from "@/components/protein/protein-screen";

export const metadata: Metadata = { title: "Protein" };

export default function Page() {
  return (
    <Screen>
      <ProteinScreen />
    </Screen>
  );
}
