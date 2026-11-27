"use client";

import { useState, useSyncExternalStore } from "react";

/**
 * A key that changes each time `open` turns true. Render a sheet's form with `key={useOpenKey(open)}`
 * so it starts fresh from its props on every open, without resetting state in an effect.
 */
export function useOpenKey(open: boolean): number {
  const [prev, setPrev] = useState(open);
  const [key, setKey] = useState(0);
  if (open !== prev) {
    setPrev(open);
    if (open) setKey((k) => k + 1);
  }
  return key;
}

const noop = () => () => {};

/** False during server rendering and hydration, true after: for browser-only state. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}
