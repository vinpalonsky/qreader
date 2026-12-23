import { defineConfig } from "@playwright/test";

const url = "http://127.0.0.1:4173/";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 20_000,
  // Uses the installed Google Chrome, so no extra browser is downloaded.
  use: { baseURL: url, channel: "chrome", trace: "retain-on-failure" },
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url,
    reuseExistingServer: false,
  },
});
