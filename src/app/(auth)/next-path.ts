"use client";

import { useSyncExternalStore } from "react";

/**
 * Where to go after signing in: `?next=` when it is a path inside the app (the plan page sends
 * people here to buy Pro), else Today. Never another origin.
 */
export function nextPath(): string {
  if (typeof window === "undefined") return "/app";
  const next = new URLSearchParams(window.location.search).get("next");
  return next && next.startsWith("/app") && !next.startsWith("//") ? next : "/app";
}

/** Keeps `?next=` on the links between the auth pages (read after hydration, so markup matches). */
export function useWithNext(): (path: string) => string {
  const next = useSyncExternalStore(
    () => () => {},
    nextPath,
    () => "/app",
  );
  return (path) => (next === "/app" ? path : `${path}?next=${encodeURIComponent(next)}`);
}
