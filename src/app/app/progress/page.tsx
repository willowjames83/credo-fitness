import type { Metadata } from "next";
import { ChartLine } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Progress" };

export default function Page() {
  return (
    <RouteStub
      title="Progress"
      icon={<ChartLine />}
      summary="Score trends, pillar breakdowns, PRs and history."
    />
  );
}
