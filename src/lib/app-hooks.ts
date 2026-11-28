"use client";

/**
 * Hooks shared by every product screen. Feature code should use these rather than re-deriving
 * the same things, so scores, units and favourites behave identically everywhere.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useUserData } from "@/data/hooks";
import { upsert } from "@/data/repo";
import {
  computeScores,
  dayKey,
  isAvoided,
  isFavorite,
  type PersonalScores,
  type DayKey,
  type DistanceUnit,
  type Id,
  type MassUnit,
  type Timestamp,
} from "@/domain";

const DEFAULT_SETTING = { favorite: false, avoid: false, note: null } as const;

/** The current time, refreshed on an interval (default: each minute) and when the tab regains focus. */
export function useNow(intervalMs: number = 60_000): Timestamp {
  // Never read the clock during server prerender (Next rejects it); the effect below sets the
  // real time as soon as the screen mounts in the browser.
  const [now, setNow] = useState<Timestamp>(() => (typeof window === "undefined" ? 0 : Date.now()));
  useEffect(() => {
    const tick = () => setNow(Date.now());
    // Screens kept alive by the router re-run effects when shown again: catch up immediately.
    tick();
    const timer = window.setInterval(tick, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs]);
  return now;
}

/** Today's local calendar day, which rolls over at midnight. */
export function useToday(): DayKey {
  return dayKey(useNow());
}

/** The user's display units. Defaults to lb / mi until a profile exists. */
export function useUnits(): { mass: MassUnit; distance: DistanceUnit } {
  const { data } = useUserData();
  const mass = data.profile?.units.mass ?? "lb";
  const distance = data.profile?.units.distance ?? "mi";
  return useMemo(() => ({ mass, distance }), [mass, distance]);
}

/** Live Credo Score and pillar scores. `undefined` while data is loading. */
export function useScores(): PersonalScores | undefined {
  const { data, loading } = useUserData();
  const now = useNow();
  return useMemo(() => (loading ? undefined : computeScores(data, now)), [data, loading, now]);
}

/** Favourite / avoid state for one exercise, with one-tap setters. */
export function useExerciseSetting(exerciseId: Id): {
  favorite: boolean;
  avoid: boolean;
  toggleFavorite: () => Promise<void>;
  setAvoid: (avoid: boolean) => Promise<void>;
  setNote: (note: string | null) => Promise<void>;
} {
  const { data } = useUserData();
  const favorite = isFavorite(data, exerciseId);
  const avoid = isAvoided(data, exerciseId);

  const toggleFavorite = useCallback(async () => {
    // A favourite cannot also be avoided: turning one on turns the other off.
    await upsert(
      "exerciseSettings",
      exerciseId,
      favorite ? { favorite: false } : { favorite: true, avoid: false },
      DEFAULT_SETTING,
    );
  }, [exerciseId, favorite]);

  const setAvoid = useCallback(
    async (next: boolean) => {
      await upsert(
        "exerciseSettings",
        exerciseId,
        next ? { avoid: true, favorite: false } : { avoid: false },
        DEFAULT_SETTING,
      );
    },
    [exerciseId],
  );

  const setNote = useCallback(
    async (note: string | null) => {
      await upsert("exerciseSettings", exerciseId, { note: note?.trim() ? note.trim() : null }, DEFAULT_SETTING);
    },
    [exerciseId],
  );

  return { favorite, avoid, toggleFavorite, setAvoid, setNote };
}
