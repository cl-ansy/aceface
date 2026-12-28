import { cloudflareTest } from "@cloudflare/vitest-plugin";
import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig, defineProject } from "vitest/config";

import { copyTemplate } from "./db/testDatabases.ts";

const SIMULATION_FILES = "{app,engine}/**/*.sim.test.ts";
// Simulation tests play a minute's worth of seeded random sessions: only `pnpm test:sim` runs them.
const runsSimulations = process.env.SIM === "1";

// Tests of pure code. Each file in the worker project starts a workerd and a database, which these do without.
const WORKER_TESTS_IN_NODE = [
  "worker/table/sittings.test.ts",
  "worker/table/tableNames.test.ts",
];

// https://developers.cloudflare.com/turnstile/troubleshooting/testing/
const TURNSTILE_ALWAYS_PASSES_SECRET_KEY =
  "1x0000000000000000000000000000000AA";

const nodeProject = defineProject({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  // Lets tests import the GLB's and a card's bytes.
  assetsInclude: ["**/*.glb", "**/*.ktx2"],
  test: {
    name: "node",
    include: runsSimulations
      ? [SIMULATION_FILES]
      : [
          "engine/**/*.test.ts",
          "app/**/*.test.{ts,tsx}",
          "db/**/*.test.ts",
          ...WORKER_TESTS_IN_NODE,
          "oxlint.config.test.ts",
        ],
    exclude: runsSimulations
      ? configDefaults.exclude
      : [...configDefaults.exclude, SIMULATION_FILES],
    // Vitest stubs CSS imports, ?raw too, and the theme test reads globals.css.
    css: { include: [/globals\.css/] },
  },
});

const workerProject = defineProject({
  plugins: [
    // Called for each test file, which gets a workerd and a Postgres database of its own.
    cloudflareTest(async ({ inject }) => ({
      config: true,
      remoteBindings: false,
      miniflare: {
        bindings: {
          BETTER_AUTH_SECRET: "a-secret-only-the-worker-tests-use",
          TURNSTILE_SECRET_KEY: TURNSTILE_ALWAYS_PASSES_SECRET_KEY,
        },
        hyperdrives: {
          POSTGRES: await copyTemplate(inject("postgresTemplate")),
        },
      },
    })),
  ],
  resolve: { tsconfigPaths: true },
  test: {
    name: "worker",
    globalSetup: ["db/testDatabases.ts"],
    setupFiles: ["worker/testing/loadWorker.ts"],
    include: ["worker/**/*.test.ts"],
    exclude: [...configDefaults.exclude, ...WORKER_TESTS_IN_NODE],
    // Its ES module wraps a CommonJS one in a way the plugin can't load unbundled.
    deps: { optimizer: { ssr: { enabled: true, include: ["obscenity"] } } },
  },
});

export default defineConfig({
  // The plugin resolves what a CommonJS package requires with this config, not the
  // project's. Without workerd, pg gets a socket that's empty outside Workers.
  ssr: { resolve: { conditions: ["workerd", "worker", "module", "browser"] } },
  test: {
    projects: runsSimulations ? [nodeProject] : [nodeProject, workerProject],
  },
});
