"use client";

import { useMemo } from "react";
import { useUserData } from "@/data/hooks";
import { isLive, type Equipment, type GymProfile } from "@/domain";

/** The active gym profile and its equipment (null when none is set). */
export function useActiveGym(): { gym: GymProfile | null; equipment: readonly Equipment[] | null } {
  const { data } = useUserData();
  return useMemo(() => {
    const gym = data.gymProfiles.find((g) => g.id === data.preferences?.activeGymProfileId && isLive(g)) ?? null;
    return { gym, equipment: gym?.equipment ?? null };
  }, [data.gymProfiles, data.preferences?.activeGymProfileId]);
}
