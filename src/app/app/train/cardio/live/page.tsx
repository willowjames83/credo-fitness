import type { Metadata } from "next";
import { CardioLivePlayer } from "@/components/cardio/live-player";

export const metadata: Metadata = { title: "Cardio session" };

/** Full-screen guided cardio timer (no tab bar: see `isChromeless`). */
export default function Page() {
  return <CardioLivePlayer />;
}
