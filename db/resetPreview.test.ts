import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

const UNREACHABLE_URL = "postgres://aceface_owner@127.0.0.1:1/aceface";

test("refuses to run on any variable but the preview's", () => {
  const { status, stderr } = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("resetPreview.ts", import.meta.url))],
    {
      encoding: "utf8",
      env: {
        PRODUCTION_MIGRATION_DATABASE_URL: UNREACHABLE_URL,
        DATABASE_URL: UNREACHABLE_URL,
      },
    },
  );

  expect({ status, stderr }).toEqual({
    status: 1,
    stderr: "PREVIEW_MIGRATION_DATABASE_URL is not set\n",
  });
});
