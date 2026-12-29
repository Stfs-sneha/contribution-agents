import { defineConfig } from "@playwright/test";
import { localEnv } from "./tests/db/helpers";

const env = localEnv();

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 15_000 },
  reporter: "line",
  use: { baseURL: "http://localhost:3100", channel: "msedge", trace: "retain-on-failure" },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3100/",
    reuseExistingServer: false,
    timeout: 90_000,
    env: { NEXT_PUBLIC_SUPABASE_URL: env.url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.publishable },
  },
});
