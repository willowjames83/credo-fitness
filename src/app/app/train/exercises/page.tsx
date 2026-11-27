import type { Metadata } from "next";
import { Library } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Exercises" };

export default function Page() {
  return (
    <RouteStub
      title="Exercises"
      icon={<Library />}
      summary="Search and filter the exercise library."
      back="/app/train"
    />
  );
}
