import type { Metadata } from "next";
import { Sparkles } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Welcome" };

export default function Page() {
  return (
    <RouteStub
      title="Welcome"
      icon={<Sparkles />}
      summary="Set up your profile, goals, equipment and first plan."
    />
  );
}
