import type { Metadata } from "next";
import { ProgramsScreen } from "@/components/programs/programs-screen";

export const metadata: Metadata = { title: "Programs" };

export default function Page() {
  return <ProgramsScreen />;
}
