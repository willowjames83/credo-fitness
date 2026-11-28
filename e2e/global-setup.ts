import { chromium, type FullConfig } from "@playwright/test";

/**
 * Warm the dev server before the workers start.
 *
 * `next dev` compiles each route (server and client bundles) on its first request. With several
 * workers opening different routes at once, those first compiles queue behind each other and the
 * first tests of every file spend their timeouts waiting on the compiler (the "seed redirect" and
 * onboarding timeouts). Loading every route once here, in a real browser so the client chunks
 * compile too, moves that cost out of the tests. Against a warm or production server this takes
 * a few seconds.
 */
const ROUTES = [
  "/app/dev/seed?plan=trial&next=/app",
  "/app",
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
  "/app/progress/lifts",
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
  "/",
];

const API = ["/api/features", "/api/billing/status", "/api/coach", "/api/auth/get-session", "/api/share", "/api/mcp/tokens"];

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) return;
  const started = Date.now();
  for (const route of API) {
    await fetch(new URL(route, baseURL), { signal: AbortSignal.timeout(120_000) }).catch(() => {});
  }
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ baseURL });
    for (const route of ROUTES) {
      // A route that fails here fails properly in its spec.
      await page.goto(route, { waitUntil: "load", timeout: 120_000 }).catch(() => {});
    }
    // Onboarding last: the seeded profile would send it straight back to Today.
    const fresh = await browser.newPage({ baseURL });
    await fresh.goto("/app/onboarding", { waitUntil: "load", timeout: 120_000 }).catch(() => {});
  } finally {
    await browser.close();
  }
  console.log(`[global-setup] warmed ${ROUTES.length} routes in ${Math.round((Date.now() - started) / 1000)} s`);
}
