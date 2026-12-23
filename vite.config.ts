import { svelte } from "@sveltejs/vite-plugin-svelte";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** What the browser lets the page do. Anything not listed is blocked, so a checked link can't be sent to another site. */
const ALLOWED = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'", // The QR reader is WebAssembly.
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** Only for the built page: the development server needs inline code to update the page live. */
const lockDown: Plugin = {
  name: "lock-down",
  apply: "build",
  transformIndexHtml: () => [
    { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: ALLOWED }, injectTo: "head-prepend" },
  ],
};

export default defineConfig({
  // Relative paths, so the page also works under github.io/qreader/.
  base: "./",
  plugins: [svelte(), lockDown],
  test: { include: ["src/**/*.test.ts"] },
});
