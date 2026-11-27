import type { Metadata } from "next";
import { HeartPulse } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Cardio" };

export default function Page() {
  return (
    <RouteStub
      title="Cardio"
      icon={<HeartPulse />}
      summary="Log sessions, Zone 2 minutes, guided protocols and VO₂ max."
      header={false}
    />
  );
}
