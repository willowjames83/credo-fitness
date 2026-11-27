import type { Metadata } from "next";
import { Timer } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Workout" };

export default function Page() {
  return (
    <RouteStub
      title="Workout"
      icon={<Timer />}
      summary="The live workout logger."
      back="/app/train"
    />
  );
}
