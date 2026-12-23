import { svelte } from "@sveltejs/vite-plugin-svelte";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig, type Plugin } from "vite";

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

export default defineConfig(({ command, isPreview }) => ({
  // Relative paths, so the page also works under github.io/qreader/.
  base: "./",
  // The server runs next to the page during development only, until QReader moves to Cloudflare.
  plugins: [svelte(), lockDown, command === "serve" && !isPreview && cloudflare()],
}));
