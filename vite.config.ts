/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // The Cloudflare plugin starts a dev server and binds ports, which unit tests never need.
    process.env.VITEST ? null : cloudflare(),
  ],
  resolve: { tsconfigPaths: true },
  test: {
    include: ["game/**/*.test.ts", "app/**/*.test.{ts,tsx}"],
  },
});
