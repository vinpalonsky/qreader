import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "qreader",
    entrypoint,
    compatibilityDate: "2026-12-17",
    env: {
      // Kept in .dev.vars on this computer, and in Cloudflare once published. Never in the code.
      GOOGLE_KEY: bindings.secret(),
      URLHAUS_KEY: bindings.secret(),
      /** Remote browsers for the sandbox. */
      BROWSER: bindings.browser(),
      VISITOR_LIMIT: bindings.rateLimit({ namespace: "1001", simple: { limit: 20, period: 60 } }),
      // For everyone together, so QReader can't be used to flood another site.
      SITE_LIMIT: bindings.rateLimit({ namespace: "1002", simple: { limit: 60, period: 60 } }),
    },
    exports: {
      SandboxAllowance: exports.durableObject({ storage: "sqlite" }),
      Sandbox: exports.durableObject({ storage: "sqlite" }),
    },
    // Only the newest version has an address.
    previewUrls: false,
    observability: {
      enabled: true,
      // Privacy: these would record visitors' details and every address we visit.
      logs: { invocationLogs: false },
      traces: { enabled: false },
    },
  },
});
