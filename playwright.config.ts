import { defineConfig } from "@playwright/test";

/** The exact version for Cloudflare, with simulated answers in most tests, and the page without a server. */
const PAGES = [
  { name: "page", port: 4173, mode: "offline", testIgnore: [/(online|launch)\.spec/, /sandbox\//] },
  { name: "online", port: 4174, mode: "production", testMatch: /(online|launch|sandbox\/.*)\.spec/ },
];

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 20_000,
  // Uses the installed Google Chrome, so no extra browser is downloaded.
  use: { channel: "chrome", trace: "retain-on-failure" },
  projects: PAGES.map(({ port, mode: _, ...project }) => ({ ...project, use: { baseURL: `http://127.0.0.1:${port}/` } })),
  webServer: PAGES.map(({ port, mode }) => ({
    // Vite normally allows one preview per project. These two serve different builds.
    command: `npx vite preview --bypass-lock --mode ${mode} --host 127.0.0.1 --port ${port} --strictPort`,
    env: { DO_NOT_TRACK: "1" },
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
  })),
});
