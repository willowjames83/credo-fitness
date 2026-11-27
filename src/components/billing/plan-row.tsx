"use client";

import { CreditCard } from "lucide-react";
import { ListRow } from "@/components/ui/list-row";
import { planLabel } from "@/lib/entitlements";
import { useEntitlement } from "./use-entitlement";

/** The You hub row: "Plan and billing", with the current plan ("Pro trial · 9 days left"). */
export function PlanRow() {
  const e = useEntitlement();
  const label = e.known ? planLabel(e) : undefined;
  return (
    <ListRow
      href="/app/you/plan"
      leading={<CreditCard />}
      title="Plan and billing"
      trailing={
        e.known ? (
          <span className="max-w-[10rem] truncate">
            {e.paymentProblem && e.source === "subscription" ? "Payment needs attention" : label}
          </span>
        ) : undefined
      }
    />
  );
}
