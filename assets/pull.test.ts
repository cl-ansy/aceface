import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Asset } from "./manifest.ts";
import { pullAssets } from "./pull.ts";

const CONTENT = "a model";
const ASSET: Asset = {
  file: "models/Table.0123456789ab.glb",
  bytes: CONTENT.length,
  sha256: createHash("sha256").update(CONTENT).digest("hex"),
};

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "assets-pull-"));
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "an-account");
  vi.stubEnv("ASSETS_READ_TOKEN", "a-token");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true });
});

function serve(body: string, status = 200) {
  const fetched = vi.fn<typeof fetch>(() =>
    Promise.resolve(new Response(body, { status })),
  );
  vi.stubGlobal("fetch", fetched);
  return fetched;
}

async function writeAsset(content: string): Promise<void> {
  const target = path.join(dir, ASSET.file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
}

function readAsset(): Promise<string> {
  return readFile(path.join(dir, ASSET.file), "utf8");
}

it("makes no request for a file that's there", async () => {
  const fetched = serve(CONTENT);
  await writeAsset(CONTENT);

  await pullAssets([ASSET], dir);

  expect(fetched).not.toHaveBeenCalled();
});

it("needs no variables when every file is there", async () => {
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", undefined);
  vi.stubEnv("ASSETS_READ_TOKEN", undefined);
  await writeAsset(CONTENT);

  await expect(pullAssets([ASSET], dir)).resolves.toBe(0);
});

it("writes a missing file", async () => {
  serve(CONTENT);

  await pullAssets([ASSET], dir);

  await expect(readAsset()).resolves.toBe(CONTENT);
});

it("replaces a file of the wrong size", async () => {
  serve(CONTENT);
  await writeAsset("half");

  await pullAssets([ASSET], dir);

  await expect(readAsset()).resolves.toBe(CONTENT);
});

it("asks the bucket for the file with the token", async () => {
  const fetched = serve(CONTENT);

  await pullAssets([ASSET], dir);

  expect(fetched).toHaveBeenCalledExactlyOnceWith(
    "https://api.cloudflare.com/client/v4/accounts/an-account/r2/buckets/aceface-assets/objects/models/Table.0123456789ab.glb",
    { headers: { Authorization: "Bearer a-token" } },
  );
});

it.each([
  ["hash", "b model"],
  ["size", "a longer model"],
])("refuses a file with the wrong %s", async (_what, body) => {
  serve(body);

  await expect(pullAssets([ASSET], dir)).rejects.toThrow(
    "isn't the file assets.json lists",
  );
});

it("writes nothing it refuses", async () => {
  serve("b model");

  await pullAssets([ASSET], dir).catch(() => undefined);

  await expect(readdir(dir)).resolves.toEqual([]);
});

it("fails with the status the bucket answers", async () => {
  serve("", 403);

  await expect(pullAssets([ASSET], dir)).rejects.toThrow("answered 403");
});

it.each(["CLOUDFLARE_ACCOUNT_ID", "ASSETS_READ_TOKEN"])(
  "says what to set when a file is missing without %s",
  async (variable) => {
    vi.stubEnv(variable, undefined);

    await expect(pullAssets([ASSET], dir)).rejects.toThrow(
      "Set ASSETS_READ_TOKEN and CLOUDFLARE_ACCOUNT_ID to download them, as the README's Game assets section says.",
    );
  },
);
