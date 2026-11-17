import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
// Next allows one dev server per project. If yours is already running, point the tests at it:
//   E2E_BASE_URL=http://localhost:3000 pnpm e2e
const external = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: external ?? `http://localhost:${PORT}`,
    locale: "sv-SE",
    timezoneId: "Europe/Stockholm",
    trace: "on-first-retry",
    // Tests stub network calls, which a service worker would answer first. The offline test turns it on.
    serviceWorkers: "block",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: external
    ? undefined
    : {
        command: `pnpm exec next ${process.env.CI ? "start" : "dev"} --port ${PORT}`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: !process.env.CI,
        // A throwaway in-memory database, so tests need no Neon and leave nothing behind.
        env: { LAPPEN_PGLITE: "memory" },
      },
});
