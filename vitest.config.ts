import path from "node:path";

import { cloudflareTest } from "@cloudflare/vitest-plugin";
import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig, defineProject } from "vitest/config";

import { copyTemplate } from "./db/testDatabases.ts";

// A test's kind is in its file's name. AGENTS.md says which kind a test is.
const DB_FILES = "**/*.db.test.ts";
const WORKER_FILES = "**/*.worker.test.ts";
const SIMULATION_FILES = "**/*.sim.test.ts";
const UNIT_FILES = "**/*.test.{ts,tsx}";

// Claude Code keeps worktrees in .claude/, each with every test in it.
const EXCLUDED = [...configDefaults.exclude, ".claude/**"];

// Simulation tests play a minute's worth of seeded random sessions: only `pnpm test:sim` runs them.
const runsSimulations = process.env.SIM === "1";

// https://developers.cloudflare.com/turnstile/troubleshooting/testing/
const TURNSTILE_ALWAYS_PASSES_SECRET_KEY =
  "1x0000000000000000000000000000000AA";

// The db project goes first, on its own. The Worker's files each start a workerd and copy a database, and beside those the db tests run past their time limit.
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

const unitProject = defineProject({
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  // Lets tests import the GLB's and a card's bytes.
  assetsInclude: ["**/*.glb", "**/*.ktx2"],
  test: {
    name: "unit",
    isolate: false,
    sequence: { groupOrder: OTHER_TESTS_ORDER },
    include: [UNIT_FILES],
    exclude: [...EXCLUDED, DB_FILES, WORKER_FILES, SIMULATION_FILES],
    // Vitest stubs CSS imports, ?raw too, and the theme test reads globals.css.
    css: { include: [/globals\.css/] },
  },
});

const simulationProject = defineProject({
  resolve: { tsconfigPaths: true },
  test: {
    name: "sims",
    include: [SIMULATION_FILES],
    exclude: EXCLUDED,
  },
});

const dbProject = defineProject({
  resolve: {
    alias: {
      "cloudflare:workers": path.join(
        import.meta.dirname,
        "worker/testing/cloudflareWorkers.ts",
      ),
    },
  },
  test: {
    name: "db",
    sequence: { groupOrder: DB_TESTS_ORDER },
    globalSetup: ["db/testDatabases.ts"],
    include: [DB_FILES],
    exclude: EXCLUDED,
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
    include: [WORKER_FILES],
    exclude: EXCLUDED,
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
      ? [simulationProject]
      : [unitProject, dbProject, workerProject],
  },
});
