import type { Metadata } from "next";
import { CardioHub } from "@/components/cardio/cardio-hub";

export const metadata: Metadata = { title: "Cardio" };

export default function Page() {
  return <CardioHub />;
}
