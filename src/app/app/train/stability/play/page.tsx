import type { Metadata } from "next";
import { RoutinePlayer } from "@/components/stability/routine-player";

export const metadata: Metadata = { title: "Routine" };

/** Full-screen guided routine player (no tab bar: see `isChromeless`). */
export default function Page() {
  return <RoutinePlayer />;
}
