"use client";

import { useRouter } from "next/navigation";
import { toast } from "@/components/ui/toast";
import { useUserData } from "@/data/hooks";
import { isLive } from "@/domain";
import { FREE_PROGRAM_LIMIT, canAddProgram } from "@/lib/entitlements";
import { planHref } from "./pro-gate";
import { useEntitlement } from "./use-entitlement";

/**
 * Free keeps `FREE_PROGRAM_LIMIT` saved programs. `guard()` returns true when another program
 * may be saved; otherwise it explains with a toast (one action: see Pro) and returns false.
 * Existing programs are never touched: a user over the limit after a trial keeps them all.
 */
export function useProgramLimit(): { canAdd: boolean; count: number; limit: number; guard: () => boolean } {
  const { data } = useUserData();
  const e = useEntitlement();
  const router = useRouter();
  const count = data.programs.filter((p) => isLive(p)).length;
  const canAdd = canAddProgram(e, count);
  return {
    canAdd,
    count,
    limit: FREE_PROGRAM_LIMIT,
    guard: () => {
      if (canAdd) return true;
      toast({
        title: `Free keeps ${FREE_PROGRAM_LIMIT} programs`,
        description: "Delete one to make room, or go Pro for unlimited programs.",
        action: { label: "See Pro", onClick: () => router.push(planHref({ feature: "unlimited_programs" })) },
      });
      return false;
    },
  };
}
