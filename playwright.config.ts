import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests on a phone viewport against the dev server on port 3202.
 * Uses the preinstalled Chromium (never run `playwright install`). Specs that need the server
 * database (e2e/sync.spec.ts) expect `.env.local` with DATABASE_URL + BETTER_AUTH_SECRET and a
 * migrated database (`npm run db:migrate`).
 */
const PORT = 3202;

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: false,
    hasTouch: true,
    trace: "off",
  },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/api/features`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
