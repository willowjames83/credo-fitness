import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Session" };

export default function Page() {
  return (
    <RouteStub
      title="Session"
      icon={<CalendarDays />}
      summary="One logged session in detail."
      back="/app/progress/history"
      size="md"
    />
  );
}
