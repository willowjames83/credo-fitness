import { defineConfig } from "@playwright/test";

/**
 * One dev server, default worker count. `PORT=3211 npm run test:e2e` starts `next dev` on that
 * port or reuses one already running there. See e2e/README.md.
 */
const port = Number(process.env.PORT ?? 3100);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: 0,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  // A dev server compiling on demand is slower than production; nothing in a test sleeps.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "off",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
    navigationTimeout: 30_000,
  },
  projects: [{ name: "phone", use: { browserName: "chromium" } }],
  webServer: {
    command: `npx next dev -p ${port}`,
    url: `http://localhost:${port}/app/dev/ui`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
