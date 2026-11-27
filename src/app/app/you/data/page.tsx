import type { Metadata } from "next";
import { Database } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Your data" };

export default function Page() {
  return (
    <RouteStub
      title="Your data"
      icon={<Database />}
      summary="Export, import or delete everything stored on this device."
      back="/app/you"
    />
  );
}
