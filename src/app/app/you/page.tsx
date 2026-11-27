import type { Metadata } from "next";
import { CircleUserRound } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "You" };

export default function Page() {
  return (
    <RouteStub
      title="You"
      icon={<CircleUserRound />}
      summary="Profile, units, theme, gyms, targets, data and account."
    />
  );
}
