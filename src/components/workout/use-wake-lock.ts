"use client";

import { useEffect } from "react";

/**
 * Keep the screen on while `enabled` (Screen Wake Lock API). The browser releases the lock when
 * the page is hidden, so it is re-acquired whenever the page becomes visible again.
 */
export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = async () => {
      if (document.visibilityState !== "visible" || (sentinel && !sentinel.released)) return;
      try {
        const s = await navigator.wakeLock.request("screen");
        if (cancelled) void s.release();
        else sentinel = s;
      } catch {
        /* denied (battery saver, no gesture yet): try again on the next visibility change */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void acquire();
    };

    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    // Some browsers only grant the lock after a user gesture.
    window.addEventListener("pointerdown", acquire, { passive: true });
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pointerdown", acquire);
      void sentinel?.release().catch(() => {});
    };
  }, [enabled]);
}
