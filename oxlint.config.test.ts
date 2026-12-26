import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { describe, expect, test } from "vitest";

import repoConfig, { RELATIVE_ENGINE_IMPORT } from "./oxlint.config.ts";

const relativeEngineImport = new RegExp(RELATIVE_ENGINE_IMPORT.regex);

describe("RELATIVE_ENGINE_IMPORT", () => {
  test.each([
    "../engine/cards.ts",
    "../../engine/blackjack/state.ts",
    "../engine",
  ])("refuses %s", (source) => {
    expect(relativeEngineImport.test(source)).toBe(true);
  });

  test.each([
    "@aceface/engine",
    "@aceface/engine/blackjack",
    "./engine",
    "./engine.ts",
    "../audio/engine",
    "../engineRoom",
  ])("allows %s", (source) => {
    expect(relativeEngineImport.test(source)).toBe(false);
  });
});

type OxlintReport = {
  readonly diagnostics: ReadonlyArray<{
    readonly filename: string;
    readonly message: string;
    readonly help: string;
  }>;
};

const LINTED_FOLDERS = ["engine", "app"] as const;

/** What oxlint reports on each file, linted together under the repo's config. */
function lintReports(
  files: Readonly<Record<string, string>>,
): ReadonlyMap<string, ReadonlyArray<string>> {
  const folder = mkdtempSync(join(tmpdir(), "aceface-oxlint-"));
  try {
    const repoConfig = join(import.meta.dirname, "oxlint.config.ts");
    // Type-aware linting needs a tsconfig, which the folder doesn't have.
    writeFileSync(
      join(folder, "oxlint.config.ts"),
      `import repoConfig from ${JSON.stringify(repoConfig)};
export default { ...repoConfig, options: { typeAware: false, typeCheck: false } };
`,
    );
    for (const linted of LINTED_FOLDERS) {
      mkdirSync(join(folder, linted));
    }
    for (const [path, source] of Object.entries(files)) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), `${source}\n`);
    }
    const { stdout } = spawnSync(
      join(import.meta.dirname, "node_modules/.bin/oxlint"),
      ["-f", "json", ...LINTED_FOLDERS],
      { cwd: folder, encoding: "utf8" },
    );
    const { diagnostics }: OxlintReport = JSON.parse(stdout);
    return new Map(
      Object.keys(files).map((path) => [
        path,
        diagnostics
          .filter(({ filename }) => filename === path)
          .map(({ message, help }) => `${message} ${help}`),
      ]),
    );
  } finally {
    rmSync(folder, { recursive: true });
  }
}

const NO_APP_OR_WORKER = "no app or Worker imports";
const NO_OTHER_PACKAGE = "only its own files, zod, vitest and node:";
const NO_TESTING = "Only tests import from testing/";
const NO_CLOCK = "The reducer takes the time as an input";
const NO_RANDOMNESS = "Randomness comes from the host";
const NO_CRYPTO = "Unexpected use of 'crypto'. Randomness comes from the host";
const NO_GLOBAL_THIS = "Unexpected use of 'globalThis'";
const NO_INTL = "Unexpected use of 'Intl'";

const importing = (source: string) => `export { value } from "${source}";`;

const READS_CLOCK = "export const at = Date.now();";
const ROLLS = "export const roll = Math.random();";

const ENGINE_REFUSED = [
  ["source", importing("../../apiContract.ts"), NO_APP_OR_WORKER],
  ["source", importing("../../worker/api.ts"), NO_APP_OR_WORKER],
  ["source", importing("../../app/lib/table.ts"), NO_APP_OR_WORKER],
  ["source", importing("./../../app/x.ts"), NO_APP_OR_WORKER],
  ["source", importing("@/lib/table"), NO_OTHER_PACKAGE],
  ["source", importing("jotai"), NO_OTHER_PACKAGE],
  ["source", importing("./testing/tables.ts"), NO_TESTING],
  ["source", importing("./testing/index.ts"), NO_TESTING],
  ["source", "export const at = globalThis.Date.now();", NO_GLOBAL_THIS],
  ["source", "export const format = new Intl.NumberFormat();", NO_INTL],
  ["source", "export const id = crypto.randomUUID();", NO_CRYPTO],
  ["a test", importing("../../app/lib/table.ts"), NO_APP_OR_WORKER],
  ["testing/", importing("jotai"), NO_OTHER_PACKAGE],
  ["testing/", READS_CLOCK, NO_CLOCK],
  ["testing/", ROLLS, NO_RANDOMNESS],
] as const;

const ENGINE_ALLOWED = [
  ["source", importing("zod")],
  ["source", importing("../cards.ts")],
  ["source", importing("./reducer.ts")],
  ["a test", importing("./testing/tables.ts")],
  ["a test", importing("vitest")],
  ["a test", importing("node:fs")],
] as const;

const ENGINE_FIXTURE_PATHS = {
  source: (name: string) => `engine/blackjack/${name}.ts`,
  "testing/": (name: string) => `engine/blackjack/testing/${name}.ts`,
  "a test": (name: string) => `engine/blackjack/${name}.test.ts`,
} as const;

const NO_DREI = "HTML in the 3D tree goes through <ui.In>";
const NO_DEEP_DREI = "Import from @react-three/drei, where";
const NO_RELATIVE_ENGINE = "Import the engine through @aceface/engine";

const NO_LAZY = "A lazy that rejects takes the table down";
const NO_MOTION_CLOCK = "Motion takes the time as now";
const NO_MOTION_CHANCE = "Every client sees the same motion";
const NO_TABLE_VIEW = "The scene reads displayedViewAtom";
const NO_ROULETTE_VIEW = "The scene reads displayedRouletteViewAtom";
const NO_LATEST_BALANCE = "Roulette's scene reads balanceCentsAtom";

const importingName = (name: string, source: string) =>
  `export { ${name} } from "${source}";`;

const DREI = "@react-three/drei";

const DEEP_HTML = importingName("Html", `${DREI}/web/Html`);
const DEFAULT_REACT = `import React from "react";
export const Part = React.lazy(() => import("./Part"));`;

const APP_REFUSED = [
  ["the scene", DEEP_HTML, NO_DEEP_DREI],
  ["app/lib", DEEP_HTML, NO_DEEP_DREI],
  ["app/account", DEEP_HTML, NO_DEEP_DREI],
  ["the scene", DEFAULT_REACT, NO_LAZY],
  ["app/lib", DEFAULT_REACT, NO_LAZY],
  ["app/account", DEFAULT_REACT, NO_LAZY],
  ["the scene", importingName("Html", DREI), NO_DREI],
  ["the scene", importingName("useGLTF", DREI), NO_DREI],
  ["a scene test", importingName("Html", DREI), NO_DREI],
  ["app/lib", importingName("Html", DREI), NO_DREI],
  ["app/account", importingName("useGLTF", DREI), NO_DREI],
  ["the timeline", importingName("Html", DREI), NO_DREI],
  ["the scene", importing("../../../engine/cards.ts"), NO_RELATIVE_ENGINE],
  ["app/lib", importing("../../engine/cards.ts"), NO_RELATIVE_ENGINE],
  [
    "the scene",
    importingName("tableViewAtom", "@/state/blackjackAtoms"),
    NO_TABLE_VIEW,
  ],
  [
    "the scene",
    importingName("tableViewAtom", "../../state/tableViews.ts"),
    NO_TABLE_VIEW,
  ],
  [
    "the scene",
    importingName("BLACKJACK_GAME_ATOMS", "@/state/tableViews"),
    NO_TABLE_VIEW,
  ],
  [
    "the scene",
    importingName("latestRouletteViewAtom", "@/state/rouletteAtoms"),
    NO_ROULETTE_VIEW,
  ],
  [
    "the scene",
    importingName("ROULETTE_GAME_ATOMS", "../../state/rouletteAtoms.ts"),
    NO_ROULETTE_VIEW,
  ],
  ["the scene", importingName("gameAtom", "@/state/game"), NO_TABLE_VIEW],
  [
    "the scene",
    importingName("gameAtom", "../../state/game.ts"),
    NO_TABLE_VIEW,
  ],
  ["the timeline", importingName("gameAtom", "@/state/game"), NO_TABLE_VIEW],
  [
    "roulette's scene",
    importingName("latestBalanceCentsAtom", "@/state/game"),
    NO_LATEST_BALANCE,
  ],
  [
    "roulette's scene",
    importingName("latestBalanceCentsAtom", "@/state/blackjackAtoms"),
    NO_LATEST_BALANCE,
  ],
  [
    "roulette's scene",
    importingName("gameAtom", "@/state/game"),
    NO_TABLE_VIEW,
  ],
  [
    "roulette's scene",
    importingName("latestRouletteViewAtom", "@/state/rouletteAtoms"),
    NO_ROULETTE_VIEW,
  ],
  ["the scene", importingName("lazy", "react"), NO_LAZY],
  ["app/lib", importingName("lazy", "react"), NO_LAZY],
  ["app/account", importingName("lazy", "react"), NO_LAZY],
  ["the timeline", READS_CLOCK, NO_MOTION_CLOCK],
  ["the timeline", ROLLS, NO_MOTION_CHANCE],
  ["the shared timeline", READS_CLOCK, NO_MOTION_CLOCK],
  ["the shared timeline", ROLLS, NO_MOTION_CHANCE],
  ["roulette's timeline", READS_CLOCK, NO_MOTION_CLOCK],
  ["roulette's timeline", ROLLS, NO_MOTION_CHANCE],
  ["cardRests.ts", READS_CLOCK, NO_MOTION_CLOCK],
  ["layout.ts", READS_CLOCK, NO_MOTION_CLOCK],
  ["purse.ts", ROLLS, NO_MOTION_CHANCE],
  ["rack.ts", ROLLS, NO_MOTION_CHANCE],
] as const;

const APP_ALLOWED = [
  ["the timeline", "export const at = performance.now();"],
  ["the scene", importingName("useState", "react")],
  ["the scene", importingName("displayedViewAtom", "@/state/blackjackAtoms")],
  ["the scene", importingName("caughtUpAtom", "@/state/game")],
  ["the scene", importingName("latestBalanceCentsAtom", "@/state/game")],
  ["roulette's scene", importingName("balanceCentsAtom", "@/state/wallet")],
  [
    "the scene",
    importingName("displayedRouletteViewAtom", "@/state/rouletteAtoms"),
  ],
  ["a scene test", importingName("tableViewAtom", "@/state/blackjackAtoms")],
  ["the scene", importingName("CameraControls", DREI)],
] as const;

const APP_FIXTURE_PATHS = {
  "the scene": (name: string) => `app/scene/blackjack/${name}.ts`,
  "a scene test": (name: string) => `app/scene/blackjack/${name}.test.ts`,
  "the timeline": (name: string) => `app/scene/blackjack/timeline/${name}.ts`,
  "the shared timeline": (name: string) =>
    `app/scene/common/timeline/${name}.ts`,
  "roulette's scene": (name: string) => `app/scene/roulette/${name}.ts`,
  "roulette's timeline": (name: string) =>
    `app/scene/roulette/timeline/${name}.ts`,
  "cardRests.ts": () => "app/scene/blackjack/pieces/cardRests.ts",
  "layout.ts": () => "app/scene/blackjack/pieces/layout.ts",
  "purse.ts": () => "app/scene/blackjack/pieces/purse.ts",
  "rack.ts": () => "app/scene/blackjack/pieces/rack.ts",
  "app/lib": (name: string) => `app/lib/${name}.ts`,
  "app/account": (name: string) => `app/account/${name}.ts`,
} as const;

function testLint<Place extends string>(
  paths: Readonly<Record<Place, (name: string) => string>>,
  refusedCode: ReadonlyArray<readonly [Place, string, string]>,
  allowedCode: ReadonlyArray<readonly [Place, string]>,
) {
  const refused = refusedCode.map(
    ([place, code, reason], index) =>
      [code, place, paths[place](`refused${index}`), reason] as const,
  );
  const allowed = allowedCode.map(
    ([place, code], index) =>
      [code, place, paths[place](`allowed${index}`)] as const,
  );
  const reports = lintReports(
    Object.fromEntries(
      [...refused, ...allowed].map(([code, , path]) => [path, code]),
    ),
  );

  test.each(refused)("refuses %s in %s", (_code, _place, path, reason) => {
    expect(reports.get(path)).toEqual([expect.stringContaining(reason)]);
  });

  test.each(allowed)("allows %s in %s", (_code, _place, path) => {
    expect(reports.get(path)).toEqual([]);
  });
}

describe("the engine's lint", () => {
  testLint(ENGINE_FIXTURE_PATHS, ENGINE_REFUSED, ENGINE_ALLOWED);
});

describe("the app's lint", () => {
  testLint(APP_FIXTURE_PATHS, APP_REFUSED, APP_ALLOWED);
});

describe("the overrides", () => {
  const paths = (repoConfig.overrides ?? []).flatMap(({ files }) => files);

  test.each(paths)("name %s, which exists", (path) => {
    const beforeGlob = path.split("*")[0] ?? path;

    expect(existsSync(join(import.meta.dirname, beforeGlob))).toBe(true);
  });
});
