import { cloudflareTest } from "@cloudflare/vitest-plugin";
import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig, defineProject } from "vitest/config";

import { copyTemplate } from "./db/testDatabases.ts";

const SIMULATION_FILES = "{app,engine}/**/*.sim.test.ts";
// Simulation tests play a minute's worth of seeded random sessions: only `pnpm test:sim` runs them.
const runsSimulations = process.env.SIM === "1";

// Tests of pure code. Each file in the worker project starts a workerd and a database, which these do without.
const WORKER_TESTS_IN_NODE = [
  "worker/table/alarmTime.test.ts",
  "worker/table/sittings.test.ts",
  "worker/table/tableNames.test.ts",
];

// https://developers.cloudflare.com/turnstile/troubleshooting/testing/
const TURNSTILE_ALWAYS_PASSES_SECRET_KEY =
  "1x0000000000000000000000000000000AA";

// The db tests go first, on their own. The Worker's files each copy a database as they start, and with those the db tests run past their time limit.
const DB_TESTS_ORDER = 0;
const OTHER_TESTS_ORDER = 1;

const BUNDLED_DEPENDENCIES = [
  // Its ES module wraps a CommonJS one in a way the plugin can't load unbundled.
  "obscenity",
  // Hundreds of modules, which each test file would load one by one.
  "better-auth",
  "better-auth/api",
  "better-auth/cookies",
  "better-auth/crypto",
  "better-auth/plugins",
  "zod",
];

const nodeProject = defineProject({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  // Lets tests import the GLB's and a card's bytes.
  assetsInclude: ["**/*.glb", "**/*.ktx2"],
  test: {
    name: "node",
    isolate: runsSimulations,
    sequence: { groupOrder: OTHER_TESTS_ORDER },
    include: runsSimulations
      ? [SIMULATION_FILES]
      : [
          "engine/**/*.test.ts",
          "app/**/*.test.{ts,tsx}",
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

// Apart from node's, since CI gives only the jobs that need it a Postgres.
const dbProject = defineProject({
  test: {
    name: "db",
    include: ["db/**/*.test.ts"],
    sequence: { groupOrder: DB_TESTS_ORDER },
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
    sequence: { groupOrder: OTHER_TESTS_ORDER },
    globalSetup: ["db/testDatabases.ts"],
    setupFiles: ["worker/testing/loadWorker.ts"],
    include: ["worker/**/*.test.ts"],
    exclude: [...configDefaults.exclude, ...WORKER_TESTS_IN_NODE],
    deps: {
      optimizer: {
        ssr: {
          enabled: true,
          include: BUNDLED_DEPENDENCIES,
          rolldownOptions: { external: [/^node:/] },
        },
      },
    },
  },
});

export default defineConfig({
  // The plugin resolves what a CommonJS package requires with this config, not the
  // project's. Without workerd, pg gets a socket that's empty outside Workers.
  ssr: { resolve: { conditions: ["workerd", "worker", "module", "browser"] } },
  test: {
    projects: runsSimulations
      ? [nodeProject]
      : [nodeProject, dbProject, workerProject],
  },
});
