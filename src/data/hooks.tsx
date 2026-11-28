"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  SINGLETON_ID,
  type CollectionName,
  type Preferences,
  type Profile,
  type ProgramState,
  type UserData,
} from "@/domain/types";
import { canUseDb } from "./db";
import { get, list, type RecordOf } from "./repo";

/**
 * Live-query hooks. Every hook re-renders when the underlying data changes, from any tab.
 * Convention: `undefined` = still loading; `null` / `[]` = loaded and empty.
 */

/** All live (non-deleted) records of a collection. `undefined` while loading. */
export function useAll<C extends CollectionName>(collection: C): RecordOf<C>[] | undefined {
  return useLiveQuery(() => (canUseDb() ? list(collection) : undefined), [collection]);
}

/** One record by id. `undefined` while loading, `null` when missing or soft-deleted. */
export function useRecord<C extends CollectionName>(
  collection: C,
  id: string | null | undefined,
): RecordOf<C> | null | undefined {
  return useLiveQuery(async () => {
    if (!canUseDb()) return undefined;
    if (!id) return null;
    return (await get(collection, id)) ?? null;
  }, [collection, id]);
}

/** The profile singleton: `undefined` loading, `null` before onboarding. */
export function useProfile(): Profile | null | undefined {
  return useRecord("profile", SINGLETON_ID);
}

/** Stored preferences: `undefined` loading, `null` when never saved (use `defaultPreferences()`). */
export function usePreferences(): Preferences | null | undefined {
  return useRecord("preferences", SINGLETON_ID);
}

/** Active program pointer: `undefined` loading, `null` when no program was ever started. */
export function useProgramState(): ProgramState | null | undefined {
  return useRecord("programState", SINGLETON_ID);
}

// ───────────────────────────── UserData ─────────────────────────────

export interface UserDataValue {
  /** The assembled, soft-delete-free snapshot. Empty (nulls and []) while loading. */
  data: UserData;
  /** True until every collection has loaded once. */
  loading: boolean;
}

const EMPTY: UserData = {
  profile: null,
  preferences: null,
  gymProfiles: [],
  programs: [],
  programState: null,
  workouts: [],
  customExercises: [],
  exerciseSettings: [],
  cardioSessions: [],
  mobilitySessions: [],
  benchmarkResults: [],
  proteinEntries: [],
  proteinPresets: [],
  bodyMetrics: [],
};

const UserDataContext = createContext<UserDataValue | null>(null);

/**
 * Holds one set of live queries for everything in `UserData` and shares the assembled object.
 * Mounted once by the app shell; read it with `useUserData()`.
 */
export function UserDataProvider({ children }: { children: ReactNode }) {
  const profile = useProfile();
  const preferences = usePreferences();
  const programState = useProgramState();
  const gymProfiles = useAll("gymProfiles");
  const programs = useAll("programs");
  const workouts = useAll("workouts");
  const customExercises = useAll("customExercises");
  const exerciseSettings = useAll("exerciseSettings");
  const cardioSessions = useAll("cardioSessions");
  const mobilitySessions = useAll("mobilitySessions");
  const benchmarkResults = useAll("benchmarkResults");
  const proteinEntries = useAll("proteinEntries");
  const proteinPresets = useAll("proteinPresets");
  const bodyMetrics = useAll("bodyMetrics");

  const value = useMemo<UserDataValue>(() => {
    const parts = [
      profile,
      preferences,
      programState,
      gymProfiles,
      programs,
      workouts,
      customExercises,
      exerciseSettings,
      cardioSessions,
      mobilitySessions,
      benchmarkResults,
      proteinEntries,
      proteinPresets,
      bodyMetrics,
    ];
    const loading = parts.some((p) => p === undefined);
    return {
      loading,
      data: {
        profile: profile ?? EMPTY.profile,
        preferences: preferences ?? EMPTY.preferences,
        programState: programState ?? EMPTY.programState,
        gymProfiles: gymProfiles ?? EMPTY.gymProfiles,
        programs: programs ?? EMPTY.programs,
        workouts: workouts ?? EMPTY.workouts,
        customExercises: customExercises ?? EMPTY.customExercises,
        exerciseSettings: exerciseSettings ?? EMPTY.exerciseSettings,
        cardioSessions: cardioSessions ?? EMPTY.cardioSessions,
        mobilitySessions: mobilitySessions ?? EMPTY.mobilitySessions,
        benchmarkResults: benchmarkResults ?? EMPTY.benchmarkResults,
        proteinEntries: proteinEntries ?? EMPTY.proteinEntries,
        proteinPresets: proteinPresets ?? EMPTY.proteinPresets,
        bodyMetrics: bodyMetrics ?? EMPTY.bodyMetrics,
      },
    };
  }, [
    profile,
    preferences,
    programState,
    gymProfiles,
    programs,
    workouts,
    customExercises,
    exerciseSettings,
    cardioSessions,
    mobilitySessions,
    benchmarkResults,
    proteinEntries,
    proteinPresets,
    bodyMetrics,
  ]);

  return <UserDataContext.Provider value={value}>{children}</UserDataContext.Provider>;
}

/** The shared `UserData` snapshot. Must be used inside the app shell (`UserDataProvider`). */
export function useUserData(): UserDataValue {
  const value = useContext(UserDataContext);
  if (!value) throw new Error("useUserData must be used inside <UserDataProvider>.");
  return value;
}
