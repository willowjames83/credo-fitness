"use client";

import { useEffect, useState } from "react";

/** Keeps the screen awake while `active`, re-acquiring the lock when the page becomes visible. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible" || (sentinel && !sentinel.released)) return;
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled) void lock.release();
        else sentinel = lock;
      } catch {
        // Denied (battery saver, unsupported context): the timer still works.
      }
    };
    void acquire();
    const onVisible = () => void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (sentinel && !sentinel.released) void sentinel.release().catch(() => {});
    };
  }, [active]);
}

/**
 * The current time, re-rendering every `intervalMs` while `running` and whenever the page becomes
 * visible again. Everything shown is derived from timestamps, so a throttled or frozen tab catches
 * up on the next tick.
 */
export function useTicker(running: boolean, intervalMs = 250): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer = running ? window.setInterval(tick, intervalMs) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [running, intervalMs]);
  return now;
}

/**
 * The current time for hub screens, refreshed each minute. Unlike `useNow` it also refreshes when
 * the component (re)mounts, so a screen kept alive in the background by the router is not stale.
 */
export function useFreshNow(intervalMs = 60_000): number {
  return useTicker(true, intervalMs);
}

/** Large clock text: "43:00", "1:05:12". */
export function formatClock(totalS: number): string {
  const s = Math.max(0, Math.floor(totalS));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${sec}`
    : `${String(m).padStart(2, "0")}:${sec}`;
}

/** Countdown text that rounds up, so a timer shows 0:01 until it really ends. */
export function formatCountdown(remainingS: number): string {
  return formatClock(Math.ceil(Math.max(0, remainingS) - 1e-6));
}
