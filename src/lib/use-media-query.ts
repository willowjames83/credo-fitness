"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Subscribe to a CSS media query. Returns `false` during server rendering. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** ≥768 px: sheets become centred dialogs. */
export const MEDIA_TABLET = "(min-width: 768px)";
/** ≥1024 px: the left rail replaces the tab bar. */
export const MEDIA_DESKTOP = "(min-width: 1024px)";
