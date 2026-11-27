import type { Metadata } from "next";
import { ChartLine } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Pillar" };

export default function Page() {
  return (
    <RouteStub
      title="Pillar"
      icon={<ChartLine />}
      summary="How this pillar's score is built and how it is trending."
      back="/app/progress"
      size="md"
    />
  );
}
