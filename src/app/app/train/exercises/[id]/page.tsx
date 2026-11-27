import type { Metadata } from "next";
import { Library } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Exercise" };

export default function Page() {
  return (
    <RouteStub
      title="Exercise"
      icon={<Library />}
      summary="Cues, common mistakes, your history and best sets."
      back="/app/train/exercises"
      size="md"
    />
  );
}
