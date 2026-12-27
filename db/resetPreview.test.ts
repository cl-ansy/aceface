import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

const UNREACHABLE_PRODUCTION_URL =
  "postgres://aceface_owner.production:a-password@127.0.0.1:1/aceface";

function runResetPreview(env: Record<string, string>) {
  const { status, stderr } = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("resetPreview.ts", import.meta.url))],
    { encoding: "utf8", env },
  );
  return { status, stderr };
}

test("refuses to run on any variable but the preview's", () => {
  const result = runResetPreview({
    PRODUCTION_MIGRATION_DATABASE_URL: UNREACHABLE_PRODUCTION_URL,
    DATABASE_URL: UNREACHABLE_PRODUCTION_URL,
  });

  expect(result).toEqual({
    status: 1,
    stderr: "PREVIEW_MIGRATION_DATABASE_URL is not set\n",
  });
});

test("refuses production's URL in the preview's variable", () => {
  const result = runResetPreview({
    PREVIEW_MIGRATION_DATABASE_URL: UNREACHABLE_PRODUCTION_URL,
  });

  expect(result).toEqual({
    status: 1,
    stderr:
      "PREVIEW_MIGRATION_DATABASE_URL has to sign in as aceface_owner.v1ozemm2j5k3, so nothing was dropped\n",
  });
});
