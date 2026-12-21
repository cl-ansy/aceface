import { defineConfig } from "vite";
import { configDefaults } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteStaticCopy } from "vite-plugin-static-copy";

import { cloudflare } from "@cloudflare/vite-plugin";

const SIMULATION_FILES = "{app,engine}/**/*.sim.test.ts";
// Simulation tests play minutes of seeded random sessions: only `pnpm test:sim` runs them.
const runsSimulations = process.env.SIM === "1";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Serves three's Basis transcoder at BASIS_TRANSCODER_PATH (app/scene/common/loaders/ktx2Loader.ts).
    viteStaticCopy({
      targets: [
        {
          src: "node_modules/three/examples/jsm/libs/basis/basis_transcoder.{js,wasm}",
          dest: "decoders/basis",
          rename: { stripBase: true },
        },
      ],
    }),
    // The Cloudflare plugin starts a dev server and binds ports, which unit tests never need.
    process.env.VITEST ? null : cloudflare(),
  ],
  resolve: { tsconfigPaths: true },
  // Lets tests import the GLB's and a card's bytes.
  assetsInclude: ["**/*.glb", "**/*.ktx2"],
  test: {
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
