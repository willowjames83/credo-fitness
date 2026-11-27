"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Per-device logger conveniences kept in localStorage: whether to ask for readiness before a
 * session, and whether to show a quick per-set reps-in-reserve tap. Not synced (they are about
 * this phone in this gym, not the training record).
 */
const listeners = new Set<() => void>();

function read(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v == null ? fallback : v === "on";
  } catch {
    return fallback;
  }
}

function useLocalFlag(key: string, fallback: boolean): [boolean, (on: boolean) => void] {
  const value = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => read(key, fallback),
    () => fallback,
  );
  const set = useCallback(
    (on: boolean) => {
      try {
        localStorage.setItem(key, on ? "on" : "off");
      } catch {
        /* private mode: keep the default */
      }
      listeners.forEach((l) => l());
    },
    [key],
  );
  return [value, set];
}

/** Ask "how do you feel?" when a session starts. On by default. */
export const useAskReadiness = () => useLocalFlag("credo.logger.readiness", true);
/** Quick per-set reps-in-reserve tap. Off by default. */
export const usePerSetRir = () => useLocalFlag("credo.logger.per-set-rir", false);
