import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "page", include: ["src/{engine,web,accuracy}/**/*.test.ts"] } },
      {
        // Runs inside Cloudflare's own server engine, on this computer.
        plugins: [cloudflareTest({ config: true, miniflare: { bindings: { GOOGLE_KEY: "test", URLHAUS_KEY: "test" } } })],
        test: { name: "server", include: ["src/worker/**/*.test.ts"] },
      },
    ],
  },
});
