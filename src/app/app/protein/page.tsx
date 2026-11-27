import type { Metadata } from "next";
import { Egg } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Protein" };

export default function Page() {
  return (
    <RouteStub
      title="Protein"
      icon={<Egg />}
      summary="Today's protein against your target, quick adds and presets."
    />
  );
}
