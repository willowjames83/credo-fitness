"use client";

import { useFreshNow } from "./player-hooks";
import { useMemo } from "react";
import { useUserData } from "@/data/hooks";
import { maxHeartRate, zoneBoundaries, type ZoneBoundary } from "@/domain/cardio/zones";
import { ageFrom } from "@/domain/units";

export interface CardioContext {
  age: number | null;
  maxHr: number;
  maxHrSource: "override" | "age";
  zones: ZoneBoundary[];
  targetMin: number;
}

/** Max heart rate (override or age-predicted), the five zones and the weekly Zone 2 target. */
export function useCardioContext(): CardioContext {
  const { data } = useUserData();
  const now = useFreshNow();
  const birthYear = data.profile?.birthYear;
  const override = data.preferences?.maxHrOverride ?? null;
  const target = data.preferences?.zone2TargetMinPerWeek;
  const age = birthYear ? ageFrom(birthYear, now) : null;
  return useMemo(() => {
    const maxHr = maxHeartRate(age ?? 40, override);
    return {
      age,
      maxHr,
      maxHrSource: override && override > 0 ? "override" : "age",
      zones: zoneBoundaries(maxHr),
      targetMin: target && target > 0 ? target : 150,
    };
  }, [age, override, target]);
}
