/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteStaticCopy } from "vite-plugin-static-copy";

import { cloudflare } from "@cloudflare/vite-plugin";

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
    include: ["game/**/*.test.ts", "app/**/*.test.{ts,tsx}"],
    // Vitest stubs CSS imports, ?raw too, and the theme test reads globals.css.
    css: { include: [/globals\.css/] },
  },
});
