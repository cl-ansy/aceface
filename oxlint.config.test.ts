import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { describe, expect, test } from "vitest";

import { RELATIVE_ENGINE_IMPORT } from "./oxlint.config.ts";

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
    for (const [path, source] of Object.entries(files)) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), `${source}\n`);
    }
    const { stdout } = spawnSync(
      join(import.meta.dirname, "node_modules/.bin/oxlint"),
      ["-f", "json", "engine"],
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

const REFUSED = [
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
  ["testing/", "export const at = Date.now();", NO_CLOCK],
  ["testing/", "export const roll = Math.random();", NO_RANDOMNESS],
] as const;

const ALLOWED = [
  ["source", importing("zod")],
  ["source", importing("../cards.ts")],
  ["source", importing("./reducer.ts")],
  ["a test", importing("./testing/tables.ts")],
  ["a test", importing("vitest")],
  ["a test", importing("node:fs")],
] as const;

const FIXTURE_PATHS = {
  source: (name: string) => `engine/blackjack/${name}.ts`,
  "testing/": (name: string) => `engine/blackjack/testing/${name}.ts`,
  "a test": (name: string) => `engine/blackjack/${name}.test.ts`,
} as const;

describe("the engine's lint", () => {
  const refused = REFUSED.map(
    ([place, code, reason], index) =>
      [code, place, FIXTURE_PATHS[place](`refused${index}`), reason] as const,
  );
  const allowed = ALLOWED.map(
    ([place, code], index) =>
      [code, place, FIXTURE_PATHS[place](`allowed${index}`)] as const,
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
});
