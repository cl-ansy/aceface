import { defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "aceface",
    compatibilityDate: "2026-12-08",
    entrypoint,
    observability: {
      enabled: true,
    },
    previewUrls: true,
    assets: {
      notFoundHandling: "single-page-application",
    },
  },
});
