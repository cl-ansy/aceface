import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteStaticCopy } from "vite-plugin-static-copy";

import { cloudflare } from "@cloudflare/vite-plugin";

import { pullAssets } from "./assets/pull.ts";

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
    {
      name: "pull-assets",
      async buildStart() {
        await pullAssets();
      },
    },
    cloudflare(),
  ],
  resolve: { tsconfigPaths: true },
});
