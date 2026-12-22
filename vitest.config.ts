import { cloudflareTest } from "@cloudflare/vitest-plugin";
import react from "@vitejs/plugin-react";
import { configDefaults, defineConfig, defineProject } from "vitest/config";

const SIMULATION_FILES = "{app,engine}/**/*.sim.test.ts";
// Simulation tests play minutes of seeded random sessions: only `pnpm test:sim` runs them.
const runsSimulations = process.env.SIM === "1";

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
  plugins: [cloudflareTest({ config: true, remoteBindings: false })],
  test: {
    name: "worker",
    include: ["worker/**/*.test.ts"],
  },
});

export default defineConfig({
  test: {
    projects: runsSimulations ? [nodeProject] : [nodeProject, workerProject],
  },
});
