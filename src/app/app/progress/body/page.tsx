import type { Metadata } from "next";
import { Scale } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Body" };

export default function Page() {
  return (
    <RouteStub
      title="Body"
      icon={<Scale />}
      summary="Bodyweight and health metrics over time."
      back="/app/progress"
    />
  );
}
