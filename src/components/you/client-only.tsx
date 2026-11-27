"use client";

import { useSyncExternalStore, type ReactNode } from "react";

const subscribe = () => () => {};

/**
 * Renders `children` only in the browser (the fallback during server prerendering and the first
 * hydration pass). Screens that read the clock (`useNow`) or IndexedDB go inside, so prerendering
 * never calls `Date.now()` (Next.js cacheComponents rejects that in the static shell) and there is
 * no server/client mismatch.
 */
export function ClientOnly({
  children,
  fallback = null,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const isClient = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return isClient ? children : fallback;
}
