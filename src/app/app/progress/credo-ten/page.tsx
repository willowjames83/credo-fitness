import type { Metadata } from "next";
import { Trophy } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "The Credo Ten" };

export default function Page() {
  return (
    <RouteStub
      title="The Credo Ten"
      icon={<Trophy />}
      summary="Ten benchmarks of a long, capable life, each loggable and scored."
      back="/app/progress"
    />
  );
}
