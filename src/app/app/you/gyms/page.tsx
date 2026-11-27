import type { Metadata } from "next";
import { Warehouse } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Gyms" };

export default function Page() {
  return (
    <RouteStub
      title="Gyms"
      icon={<Warehouse />}
      summary="Gym profiles and the equipment each one has."
      back="/app/you"
    />
  );
}
