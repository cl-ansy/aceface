import { bindings, defineConfig, exports, triggers } from "cf/config";
import { PREVIEW_DB, PRODUCTION_DB } from "./cloudflare.resources.ts";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig(({ isPreview }) => ({
  worker: {
    name: "aceface",
    compatibilityDate: "2026-12-08",
    entrypoint,
    observability: {
      enabled: true,
      issues: { enabled: true },
    },
    workersDev: true,
    previewUrls: true,
    domains: ["gambaly.com", "aceface.io"],
    triggers: [triggers.scheduled({ schedule: "17 * * * *" })],
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*", "/table/*"],
    },
    exports: {
      TableObject: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      DB: bindings.d1(isPreview ? PREVIEW_DB : PRODUCTION_DB),
      EMAIL: bindings.sendEmail(),
      BETTER_AUTH_SECRET: bindings.secret(),
      TURNSTILE_SECRET_KEY: bindings.secret(),
    },
  },
}));
