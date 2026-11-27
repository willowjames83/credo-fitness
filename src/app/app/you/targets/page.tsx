import type { Metadata } from "next";
import { Target } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Targets" };

export default function Page() {
  return (
    <RouteStub
      title="Targets"
      icon={<Target />}
      summary="Training days, Zone 2 minutes and protein target."
      back="/app/you"
    />
  );
}
