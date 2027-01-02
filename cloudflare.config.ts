import { bindings, defineConfig, exports } from "cf/config";
import {
  POSTGRES_REGION,
  PREVIEW_HYPERDRIVE,
  PRODUCTION_HYPERDRIVE,
} from "./cloudflare.resources.ts";
import {
  databaseUrl,
  DEV_DATABASE,
  LOCAL_ADMIN_URL,
  WORKER,
} from "./db/local.ts";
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
    placement: { region: POSTGRES_REGION },
    workersDev: true,
    previewUrls: true,
    domains: ["gambaly.com", "aceface.io"],
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/admin", "/admin/*", "/api/*", "/lobby/*", "/table/*"],
    },
    exports: {
      LobbyObject: exports.durableObject({ storage: "sqlite" }),
      TableObject: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      ASSETS: bindings.assets(),
      POSTGRES: bindings.hyperdrive({
        id: isPreview ? PREVIEW_HYPERDRIVE.id : PRODUCTION_HYPERDRIVE.id,
        dev: {
          connectionString: databaseUrl(LOCAL_ADMIN_URL, WORKER, DEV_DATABASE),
        },
      }),
      EMAIL: bindings.sendEmail(),
      // A namespace is the account's: limits with the same one share their counts, previews included.
      PLAYER_REQUEST_LIMIT: bindings.rateLimit({
        namespace: "16801",
        simple: { limit: 100, period: 60 },
      }),
      CANVAS_FAILURE_LIMIT: bindings.rateLimit({
        namespace: "16802",
        simple: { limit: 10, period: 60 },
      }),
      BETTER_AUTH_SECRET: bindings.secret(),
      TURNSTILE_SECRET_KEY: bindings.secret(),
    },
  },
}));
