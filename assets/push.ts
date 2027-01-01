import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { z } from "zod";

import type { Asset } from "./manifest.ts";
import { ASSETS, BUCKET, GAME_DIR, isIntact } from "./manifest.ts";

/** The most the API lists at once. A file past it is uploaded again, which changes nothing. */
const LISTED_OBJECTS = 1000;

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".glb": "model/gltf-binary",
  ".json": "application/json",
  ".ktx2": "image/ktx2",
  ".webp": "image/webp",
};

const objectsSchema = z.array(z.object({ key: z.string(), size: z.number() }));

/** Runs a `cf` command and gives what it prints. */
type RunCf = (args: ReadonlyArray<string>) => Promise<string>;

async function runInstalledCf(args: ReadonlyArray<string>): Promise<string> {
  const { stdout } = await promisify(execFile)("cf", [...args]);
  return stdout;
}

function contentType(file: string): string {
  const type = CONTENT_TYPES[path.extname(file)];
  if (type === undefined) {
    throw new Error(`${file} needs a content type in assets/push.ts`);
  }
  return type;
}

async function assetsToUpload(
  assets: ReadonlyArray<Asset>,
  runCf: RunCf,
): Promise<ReadonlyArray<Asset>> {
  const listed = await runCf([
    "r2",
    "objects",
    "list",
    "--bucket-name",
    BUCKET,
    "--per-page",
    String(LISTED_OBJECTS),
  ]);
  const objects = objectsSchema.parse(JSON.parse(listed));
  return assets.filter(
    ({ file, bytes }) =>
      !objects.some(({ key, size }) => key === file && size === bytes),
  );
}

/** Uploads what the bucket lacks, and gives the files that was. */
export async function pushAssets(
  assets: ReadonlyArray<Asset> = ASSETS,
  dir: string = GAME_DIR,
  runCf: RunCf = runInstalledCf,
): Promise<ReadonlyArray<string>> {
  const uploads = await assetsToUpload(assets, runCf);
  for (const asset of uploads) {
    const source = path.join(dir, asset.file);
    if (!isIntact(await readFile(source), asset)) {
      throw new Error(`${source} isn't the file assets.json lists`);
    }
    await runCf([
      "r2",
      "objects",
      "put",
      asset.file,
      "--bucket-name",
      BUCKET,
      "--file",
      source,
      "--content-type",
      contentType(asset.file),
    ]);
  }
  return uploads.map(({ file }) => file);
}

if (import.meta.main) {
  const uploaded = await pushAssets();
  process.stdout.write(
    [
      `Uploaded ${uploaded.length} of ${ASSETS.length} files`,
      ...uploaded,
      "",
    ].join("\n"),
  );
}
