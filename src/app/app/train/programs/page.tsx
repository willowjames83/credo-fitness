import type { Metadata } from "next";
import { LayoutList } from "lucide-react";
import { RouteStub } from "@/components/app/route-stub";

export const metadata: Metadata = { title: "Programs" };

export default function Page() {
  return (
    <RouteStub
      title="Programs"
      icon={<LayoutList />}
      summary="Your programs, the library and the custom builder."
      back="/app/train"
    />
  );
}
