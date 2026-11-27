import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "History" };

export default function Page() {
  return (
    <RouteStub
      title="History"
      icon={<CalendarDays />}
      summary="Every workout, cardio and stability session."
      back="/app/progress"
    />
  );
}
