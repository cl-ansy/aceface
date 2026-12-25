import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig, defineProject } from "vitest/config";

const SIMULATION_FILES = "{app,engine}/**/*.sim.test.ts";
// Simulation tests play minutes of seeded random sessions: only `pnpm test:sim` runs them.
const runsSimulations = process.env.SIM === "1";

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
    cloudflareTest(async () => ({
      config: true,
      remoteBindings: false,
      miniflare: {
        bindings: {
          BETTER_AUTH_SECRET: "a-secret-only-the-worker-tests-use",
          TURNSTILE_SECRET_KEY: TURNSTILE_ALWAYS_PASSES_SECRET_KEY,
          TEST_MIGRATIONS: await readD1Migrations("migrations"),
        },
      },
    })),
  ],
  resolve: { tsconfigPaths: true },
  test: {
    name: "worker",
    setupFiles: ["worker/testing/applyMigrations.ts"],
    include: ["worker/**/*.test.ts"],
    // Its ES module wraps a CommonJS one in a way the plugin can't load unbundled.
    deps: { optimizer: { ssr: { enabled: true, include: ["obscenity"] } } },
  },
});

export default defineConfig({
  test: {
    projects: runsSimulations ? [nodeProject] : [nodeProject, workerProject],
  },
});
