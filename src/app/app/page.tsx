import type { Metadata } from "next";
import { Sun } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Today" };

export default function Page() {
  return (
    <RouteStub
      title="Today"
      icon={<Sun />}
      summary="Your Credo Score, today's session and this week at a glance."
    />
  );
}
