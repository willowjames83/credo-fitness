import type { FullConfig } from "@playwright/test";

/**
 * Warm the dev server before the workers start.
 *
 * `next dev` compiles each route on its first request. With several workers opening different
 * routes at once, those first compiles queue behind each other and the first tests of every file
 * spend their timeouts waiting on the compiler (the "seed redirect" and onboarding timeouts).
 * Requesting every route once, one at a time, here moves that cost out of the tests. Against a
 * production server this is a quick no-op.
 */
const ROUTES = [
  "/app/dev/seed",
  "/app",
  "/app/onboarding",
  "/app/train",
  "/app/train/session",
  "/app/train/programs",
  "/app/train/programs/demo-plan",
  "/app/train/exercises",
  "/app/train/exercises/barbell_back_squat",
  "/app/train/cardio",
  "/app/train/cardio/live",
  "/app/train/stability",
  "/app/train/stability/drills",
  "/app/train/stability/play",
  "/app/protein",
  "/app/progress",
  "/app/progress/strength",
  "/app/progress/credo-ten",
  "/app/progress/history",
  "/app/progress/history/x",
  "/app/progress/body",
  "/app/coach",
  "/app/you",
  "/app/you/profile",
  "/app/you/units",
  "/app/you/gyms",
  "/app/you/targets",
  "/app/you/data",
  "/app/you/account",
  "/app/you/plan",
  "/app/you/connections",
  "/app/dev/share",
  "/s/notacode0000",
  "/login",
  "/signup",
  "/api/features",
  "/api/billing/status",
  "/api/coach",
  "/api/auth/get-session",
];

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) return;
  const started = Date.now();
  for (const route of ROUTES) {
    try {
      await fetch(new URL(route, baseURL), { redirect: "manual", signal: AbortSignal.timeout(120_000) });
    } catch {
      // A route that fails here fails properly in its spec.
    }
  }
  console.log(`[global-setup] warmed ${ROUTES.length} routes in ${Math.round((Date.now() - started) / 1000)} s`);
}
