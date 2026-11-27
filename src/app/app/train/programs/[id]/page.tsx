import type { Metadata } from "next";
import { LayoutList } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Program" };

export default function Page() {
  return (
    <RouteStub
      title="Program"
      icon={<LayoutList />}
      summary="One program: its days, exercises and progression."
      back="/app/train/programs"
      size="md"
    />
  );
}
