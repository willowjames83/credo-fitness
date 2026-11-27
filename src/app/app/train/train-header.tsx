"use client";

import { usePathname } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";

const HUBS = [
  { value: "strength", label: "Strength", href: "/app/train" },
  { value: "cardio", label: "Cardio", href: "/app/train/cardio" },
  { value: "stability", label: "Stability", href: "/app/train/stability" },
] as const;

/** Shown only on the three hub routes; never on the session, programs or exercises pages. */
export function TrainHeader() {
  const pathname = usePathname();
  const hub = HUBS.find((h) => h.href === pathname);
  if (!hub) return null;
  return (
    <PageHeader title="Train">
      <SegmentedControl
        label="Training type"
        value={hub.value}
        options={HUBS.map((h) => ({ value: h.value, label: h.label, href: h.href }))}
      />
    </PageHeader>
  );
}
