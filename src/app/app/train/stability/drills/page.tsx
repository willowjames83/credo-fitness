import type { Metadata } from "next";
import { DrillLibrary } from "@/components/stability/drill-library";

export const metadata: Metadata = { title: "Drill library" };

export default function Page() {
  return <DrillLibrary />;
}
