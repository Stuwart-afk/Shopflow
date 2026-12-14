import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  webServer: process.env.SHOPFLOW_TEST_SERVERS === "1" ? [
    { command: "node dist/main.js", cwd: "../backend", url: process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001" },
    { command: "npm run start", url: "http://localhost:3000/login" },
  ] : undefined,
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
