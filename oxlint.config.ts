import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: cloudflare.ignorePatterns,
  options: { typeAware: true, typeCheck: false },
  overrides: [
    {
      files: ["app/scene/**"],
      rules: { "react/no-unknown-property": "off" },
    },
    {
      files: ["app/components/ui/**", "cloudflare.config.ts"],
      rules: { "import/no-namespace": "off" },
    },
    {
      files: ["game/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              {
                group: ["@/**", "**/app/**", "**/worker/**"],
                message: "game/ holds pure logic: no app or Worker imports.",
              },
            ],
          },
        ],
      },
    },
  ],
});
