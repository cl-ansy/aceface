import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "oxlint";

// Matches only ../ segments then engine, as the repo's engine/ is reached from app/ and worker/.
export const RELATIVE_ENGINE_IMPORT = {
  regex: String.raw`^(\.\./)+engine(/|$)`,
  message: "Import the engine through @aceface/engine.",
};

const DREI_IMPORT = {
  name: "@react-three/drei",
  importNames: ["Html", "useGLTF"],
  message:
    "HTML in the 3D tree goes through <ui.In>, and a GLB loads through useModelNodes.",
};

const LAZY_IMPORT = {
  name: "react",
  importNames: ["lazy", "default"],
  message:
    "A lazy that rejects takes the table down: load it with orLoadFailed, and import React's other parts by name.",
};

const DEEP_DREI_IMPORT = {
  regex: "^@react-three/drei/",
  message: "Import from @react-three/drei, where Html and useGLTF are refused.",
};

// A later override's no-restricted-imports replaces an earlier one's, so every
// override for app/ takes its imports from here.
function appImports(...patterns: ReadonlyArray<object>) {
  return {
    paths: [DREI_IMPORT, LAZY_IMPORT],
    patterns: [...patterns, DEEP_DREI_IMPORT, RELATIVE_ENGINE_IMPORT],
  };
}

const TABLE_VIEW_IMPORT = {
  regex: String.raw`(^|/)state/(blackjackAtoms|tableViews)(\.ts)?$`,
  importNames: ["tableViewAtom", "BLACKJACK_GAME_ATOMS"],
  message:
    "The scene reads displayedViewAtom. For what the table's latest view has, add an atom in app/state/.",
};

const ROULETTE_VIEW_IMPORT = {
  regex: String.raw`(^|/)state/rouletteAtoms(\.ts)?$`,
  importNames: ["latestRouletteViewAtom", "ROULETTE_GAME_ATOMS"],
  message:
    "The scene reads displayedRouletteViewAtom. The latest view has the number while the ball still rolls.",
};

const GAME_ATOM_IMPORT = {
  regex: String.raw`(^|/)state/game(\.ts)?$`,
  importNames: ["gameAtom"],
  message: TABLE_VIEW_IMPORT.message,
};

const LATEST_BALANCE_IMPORT = {
  regex: String.raw`(^|/)state/(game|blackjackAtoms)(\.ts)?$`,
  importNames: ["latestBalanceCentsAtom"],
  message:
    "Roulette's scene reads balanceCentsAtom. The latest balance has the win while the ball still rolls.",
};

const APP_OR_WORKER_IMPORT = {
  regex: String.raw`\.\./(app/|worker/|apiContract)`,
  message: "engine/ holds pure logic: no app or Worker imports.",
};

// Has to stay the last pattern: once a group's ! entries let a path back in, no pattern after it, and no other group, reports that path.
const OTHER_PACKAGE_IMPORT = {
  group: ["*", "!zod", "!vitest", "!node:*", "!./**", "!../**"],
  message: "engine/ imports only its own files, zod, vitest and node:.",
};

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
      files: ["engine/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              APP_OR_WORKER_IMPORT,
              {
                regex: String.raw`/testing(/|$)`,
                message: "Only tests import from testing/.",
              },
              OTHER_PACKAGE_IMPORT,
            ],
          },
        ],
        "no-restricted-globals": [
          "error",
          {
            name: "Date",
            message: "The reducer takes the time as an input: pass now.",
          },
          {
            name: "crypto",
            message: "Randomness comes from the host.",
          },
          {
            name: "globalThis",
            message: "Time and randomness come from the host.",
          },
          {
            name: "Intl",
            message: "Its formatters read the clock and the locale.",
          },
        ],
        "no-restricted-properties": [
          "error",
          {
            object: "Math",
            property: "random",
            message: "Randomness comes from the host.",
          },
        ],
      },
    },
    {
      files: ["worker/**"],
      rules: {
        // Workers Issues records a caught error only once it's logged. Workers Logs keeps info lines.
        "no-console": ["error", { allow: ["error", "info"] }],
        "no-restricted-imports": [
          "error",
          { patterns: [RELATIVE_ENGINE_IMPORT] },
        ],
      },
    },
    {
      files: ["app/**"],
      rules: {
        "no-restricted-imports": ["error", appImports()],
      },
    },
    {
      files: ["app/scene/**"],
      // The scene's tests set the view, as the connection does.
      excludeFiles: ["**/*.test.{ts,tsx}"],
      rules: {
        "no-restricted-imports": [
          "error",
          appImports(TABLE_VIEW_IMPORT, ROULETTE_VIEW_IMPORT, GAME_ATOM_IMPORT),
        ],
      },
    },
    {
      files: ["app/scene/roulette/**"],
      excludeFiles: ["**/*.test.{ts,tsx}"],
      rules: {
        "no-restricted-imports": [
          "error",
          appImports(
            TABLE_VIEW_IMPORT,
            ROULETTE_VIEW_IMPORT,
            GAME_ATOM_IMPORT,
            LATEST_BALANCE_IMPORT,
          ),
        ],
      },
    },
    {
      files: [
        "app/scene/common/timeline/**",
        "app/scene/blackjack/timeline/**",
        "app/scene/roulette/timeline/**",
        "app/scene/blackjack/pieces/cardRests.ts",
        "app/scene/blackjack/pieces/layout.ts",
        "app/scene/blackjack/pieces/purse.ts",
        "app/scene/blackjack/pieces/rack.ts",
      ],
      rules: {
        "no-restricted-globals": [
          "error",
          { name: "Date", message: "Motion takes the time as now." },
        ],
        "no-restricted-properties": [
          "error",
          {
            object: "Math",
            property: "random",
            message:
              "Every client sees the same motion: seed it through random.ts.",
          },
        ],
      },
    },
    {
      files: ["app/lib/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          appImports({
            group: ["@/scene/**", "**/scene/**"],
            message: "app/lib is shared by the app: no scene imports.",
          }),
        ],
      },
    },
    {
      files: ["engine/**/*.test.ts", "engine/**/testing/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          { patterns: [APP_OR_WORKER_IMPORT, OTHER_PACKAGE_IMPORT] },
        ],
      },
    },
  ],
});
