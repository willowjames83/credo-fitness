import type { Metadata } from "next";
import { Footprints } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Stability" };

export default function Page() {
  return (
    <RouteStub
      title="Stability"
      icon={<Footprints />}
      summary="Warm-ups, McGill Big 3, mobility and balance routines."
      header={false}
    />
  );
}
