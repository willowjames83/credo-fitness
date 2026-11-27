"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * False during SSR and hydration, true after. Used to mount motion-driven charts on the client
 * only: their first render depends on prefers-reduced-motion, which the server cannot know.
 */
export function useMounted(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}
