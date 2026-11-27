import type { Metadata } from "next";
import { KeyRound } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Account" };

export default function Page() {
  return (
    <RouteStub
      title="Account"
      icon={<KeyRound />}
      summary="Sign in to sync across devices."
      back="/app/you"
    />
  );
}
