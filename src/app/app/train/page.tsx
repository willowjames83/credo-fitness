import type { Metadata } from "next";
import { TrainHub } from "@/components/train/train-hub";

export const metadata: Metadata = { title: "Strength" };

export default function Page() {
  return <TrainHub />;
}
