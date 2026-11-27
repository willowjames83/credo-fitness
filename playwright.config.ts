import { defineConfig } from "@playwright/test";

const port = Number(process.env.PORT ?? 3100);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "off",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
  },
  projects: [{ name: "phone", use: { browserName: "chromium" } }],
  webServer: {
    command: `npx next dev -p ${port}`,
    url: `http://localhost:${port}/app/dev/ui`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
