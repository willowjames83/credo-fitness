"use client";

import { Suspense, use, type ReactNode } from "react";
import { browser } from "react-dom";

/**
 * Renders `children` in the browser only; `fallback` (a skeleton) is what prerendering and the
 * server HTML show. The one helper for screens built from data on this device (IndexedDB) and the
 * current time (`useNow`): their first browser render cannot match server HTML, and prerendering
 * must never read the clock.
 *
 *   <BrowserOnly fallback={<ScreenSkeleton />}>
 *     <TodayScreen />
 *   </BrowserOnly>
 *
 * Built on React's `use(browser())`, which defers the subtree to the browser at the nearest
 * Suspense boundary (this component provides it). Content that should be indexed stays outside.
 */
export function BrowserOnly({
  children,
  fallback = null,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return (
    <Suspense fallback={fallback}>
      <InBrowser>{children}</InBrowser>
    </Suspense>
  );
}

function InBrowser({ children }: { children: ReactNode }) {
  use(browser("This screen is built from data stored on this device."));
  return children;
}
