import { defineConfig } from "@playwright/test";

/** The page as published today, and the page with online checks. Their server is simulated in the tests. */
const PAGES = [
  { name: "page", port: 4173, outDir: "dist", testIgnore: [/online\.spec/, /sandbox\//] },
  { name: "online", port: 4174, outDir: "dist-online", testMatch: /(online|sandbox\/.*)\.spec/ },
];

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 20_000,
  // Uses the installed Google Chrome, so no extra browser is downloaded.
  use: { channel: "chrome", trace: "retain-on-failure" },
  projects: PAGES.map(({ port, outDir: _, ...project }) => ({ ...project, use: { baseURL: `http://127.0.0.1:${port}/` } })),
  webServer: PAGES.map(({ port, outDir }) => ({
    // Vite normally allows one preview per project. These two serve different folders.
    command: `npx vite preview --bypass-lock --outDir ${outDir} --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
  })),
});
