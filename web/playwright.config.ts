import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  webServer:
    process.env.SHOPFLOW_FINDING_UI === "1"
      ? {
          command: "npm run start -- -H 127.0.0.1 -p 34713",
          url: "http://127.0.0.1:34713/login",
        }
      : process.env.SHOPFLOW_TEST_SERVERS === "1"
        ? [
            {
              command: "node dist/main.js",
              env:{SMTP_HOST:"127.0.0.1",SMTP_PORT:"34719",SMTP_SECURE:"false",SMTP_USER:" ",SMTP_PASS:" "},
              cwd: "../backend",
              url: process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001",
            },
            { command: "npm run start", url: "http://localhost:3000/login" },
          ]
        : undefined,
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL:
      process.env.SHOPFLOW_FINDING_UI === "1"
        ? "http://127.0.0.1:34713"
        : process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000",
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
