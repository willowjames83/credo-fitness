import type { Metadata } from "next";
import { StabilityHub } from "@/components/stability/stability-hub";

export const metadata: Metadata = { title: "Stability" };

export default function Page() {
  return <StabilityHub />;
}
