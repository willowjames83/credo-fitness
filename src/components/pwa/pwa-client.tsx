"use client";

import { useEffect } from "react";
import { capturePwaInstallEvents } from "./install-store";

const SW_URL = "/sw.js";

/**
 * Mounted once in the root layout. Registers the service worker in production builds only, and
 * starts listening for the install prompt so `InstallPrompt` can offer it later.
 *
 * Update path: a new worker installs in the background and waits. It takes over at the next
 * launch: either when every Credo tab or window has closed, or, at the next page load that came
 * from the network (we're online), by asking it to skip waiting. The page that asks was itself
 * just served fresh from the network, so it already matches the new version.
 */
export function PwaClient() {
  useEffect(() => {
    capturePwaInstallEvents();
    if (!("serviceWorker" in navigator)) return;

    if (process.env.NODE_ENV !== "production") {
      // Development never uses a worker; remove one left over from a local production run.
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => regs.forEach((r) => r.unregister()));
      return;
    }

    let cancelled = false;
    let lastCheck = Date.now();

    const activateWaiting = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting && navigator.onLine) reg.waiting.postMessage({ type: "SKIP_WAITING" });
    };

    const register = async () => {
      try {
        const reg = await navigator.serviceWorker.register(SW_URL, {
          scope: "/",
          updateViaCache: "none",
        });
        if (cancelled) return;
        activateWaiting(reg);
        const onVisible = () => {
          // Long-lived standalone windows rarely navigate; check for a new version now and then.
          if (document.visibilityState === "visible" && Date.now() - lastCheck > 60 * 60 * 1000) {
            lastCheck = Date.now();
            reg.update().catch(() => {});
          }
        };
        document.addEventListener("visibilitychange", onVisible);
      } catch {
        // Registration failing (private mode, blocked storage) only costs offline support.
      }
    };

    if (document.readyState === "complete") void register();
    else window.addEventListener("load", () => void register(), { once: true });

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
