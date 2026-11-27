"use client";

import { useEffect, useState } from "react";
import { seedDemoData } from "@/data/dev-seed";
import { updateProfile } from "@/data/repo";

const DAY = 86_400_000;

/**
 * `/app/dev/seed[?plan=trial|free][&next=/app/…]`
 *
 * Replaces local data with the demo user (eight weeks of history), then opens `next` (default
 * Today). `plan` fixes the demo user's plan when billing is on, by when they onboarded on this
 * device (a guest's Pro trial runs from onboarding; an account created afterwards inherits it):
 *
 * - `trial` (default): onboarded yesterday, so the 14-day Pro trial is running and every feature
 *   is open;
 * - `free`: onboarded with the history, eight weeks ago, so the trial is over.
 *
 * With billing off the plan makes no difference: everything is unlocked.
 */
export function SeedDemo() {
  const [status, setStatus] = useState<"seeding" | "done" | "error">("seeding");

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    const plan = params.get("plan") === "free" ? "free" : "trial";
    (async () => {
      const now = Date.now();
      await seedDemoData(now);
      if (plan === "trial") await updateProfile({ onboardedAt: now - DAY });
      try {
        // The cached billing status belongs to whoever used this browser before.
        localStorage.removeItem("credo-billing-status");
      } catch {
        // Storage unavailable: nothing cached either.
      }
    })()
      .then(() => {
        if (cancelled) return;
        setStatus("done");
        const next = params.get("next") ?? "/app";
        window.location.replace(next.startsWith("/app") ? next : "/app");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="p-6 text-15 text-text-2" data-seed-status={status}>
      {status === "error" ? "Could not seed demo data." : "Seeding demo data…"}
    </main>
  );
}
