import type { Metadata } from "next";
import { Dumbbell } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Strength" };

export default function Page() {
  return (
    <RouteStub
      title="Strength"
      icon={<Dumbbell />}
      summary="Today's session, your active program and recent workouts."
      header={false}
    />
  );
}
