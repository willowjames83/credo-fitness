"use client";

import { use, type ReactNode } from "react";
import { browser } from "react-dom";

/**
 * Renders its children in the browser only. Screens built from local data and the current time
 * (IndexedDB, `Date.now()`) cannot be prerendered meaningfully; wrap them in `<Suspense>` with a
 * skeleton fallback and this boundary.
 */
export function BrowserOnly({ children }: { children: ReactNode }) {
  use(browser("This screen is built from data stored on this device."));
  return children;
}
