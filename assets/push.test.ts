import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Asset } from "./manifest.ts";
import { pushAssets } from "./push.ts";

function asset(file: string, content: string): Asset {
  return {
    file,
    bytes: content.length,
    sha256: createHash("sha256").update(content).digest("hex"),
  };
}

const TABLE = asset("Table.glb", "a table");
const COIN = asset("coin.webp", "a coin");

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "assets-push-"));
  await writeFile(path.join(dir, TABLE.file), "a table");
  await writeFile(path.join(dir, COIN.file), "a coin");
});

afterEach(async () => {
  await rm(dir, { recursive: true });
});

/** A `cf` whose bucket holds these. */
function cfWith(objects: ReadonlyArray<{ key: string; size: number }>) {
  return vi.fn((args: ReadonlyArray<string>) =>
    Promise.resolve(args.includes("list") ? JSON.stringify(objects) : "{}"),
  );
}

it("uploads every file to an empty bucket", async () => {
  const uploaded = await pushAssets([TABLE, COIN], dir, cfWith([]));

  expect(uploaded).toEqual([TABLE.file, COIN.file]);
});

it("skips a file the bucket has", async () => {
  const cf = cfWith([{ key: TABLE.file, size: TABLE.bytes }]);

  const uploaded = await pushAssets([TABLE, COIN], dir, cf);

  expect(uploaded).toEqual([COIN.file]);
});

it("uploads a file the bucket has at another size", async () => {
  const cf = cfWith([{ key: TABLE.file, size: 1 }]);

  const uploaded = await pushAssets([TABLE], dir, cf);

  expect(uploaded).toEqual([TABLE.file]);
});

it("puts a file under its own name with its type", async () => {
  const cf = cfWith([]);

  await pushAssets([TABLE], dir, cf);

  expect(cf).toHaveBeenLastCalledWith([
    "r2",
    "objects",
    "put",
    TABLE.file,
    "--bucket-name",
    "aceface-assets",
    "--file",
    path.join(dir, TABLE.file),
    "--content-type",
    "model/gltf-binary",
  ]);
});

it("refuses a file that isn't the one listed", async () => {
  await writeFile(path.join(dir, TABLE.file), "b table");

  await expect(pushAssets([TABLE], dir, cfWith([]))).rejects.toThrow(
    "isn't the file assets.json lists",
  );
});
