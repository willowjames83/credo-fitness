import type { Metadata } from "next";
import { UserRound } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Profile" };

export default function Page() {
  return (
    <RouteStub
      title="Profile"
      icon={<UserRound />}
      summary="Name, age, sex, height, weight and units."
      back="/app/you"
    />
  );
}
