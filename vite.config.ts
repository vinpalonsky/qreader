import { svelte } from "@sveltejs/vite-plugin-svelte";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig, type Plugin } from "vite";

/** What the browser lets the page do. Anything not listed is blocked, so a checked link can't be sent to another site. */
const allowed = (isOnline: boolean) => [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'", // The QR reader is WebAssembly.
  "style-src 'self'",
  "font-src 'self'",
  // The remote browser's picture arrives as data, inside our server's answer.
  isOnline ? "img-src 'self' data:" : "img-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** Sent with every file. The page repeats the first rule inside itself, but only a header can forbid other sites to embed it. */
const HEADERS = `/*
  Content-Security-Policy: ${allowed(true)}; frame-ancestors 'none'
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=()
  Cross-Origin-Opener-Policy: same-origin
  Strict-Transport-Security: max-age=31536000

# Their names change with their content.
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;

/** Cloudflare reads this file and doesn't publish it. */
const sendHeaders: Plugin = {
  name: "send-headers",
  apply: "build",
  applyToEnvironment: ({ name }) => name === "client",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "_headers", source: HEADERS });
  },
};

/** Only for the built page: the development server needs inline code to update the page live. */
const lockDown = (isOnline: boolean): Plugin => ({
  name: "lock-down",
  apply: "build",
  transformIndexHtml: () => [
    { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: allowed(isOnline) }, injectTo: "head-prepend" },
  ],
});

/**
 * `vite build` makes the version for Cloudflare: page and server together, in `.cloudflare/output/`.
 * `--mode offline` makes a page without a server, which checks only addresses. The browser tests use both.
 */
export default defineConfig(({ mode }) => {
  const isOnline = mode !== "offline";
  return {
    base: "./",
    define: { __ONLINE__: isOnline },
    build: isOnline ? {} : { outDir: "dist" },
    plugins: [svelte(), lockDown(isOnline), isOnline && [sendHeaders, cloudflare()]],
  };
});
