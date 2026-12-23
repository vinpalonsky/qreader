import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Relative paths, so the page also works under github.io/qreader/.
  base: "./",
  plugins: [svelte()],
  test: { include: ["src/**/*.test.ts"] },
});
