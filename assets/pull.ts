import { createHash } from "node:crypto";
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import manifest from "../assets.json" with { type: "json" };

export interface Asset {
  /** Its path under GAME_DIR, and its key in the bucket. */
  readonly file: string;
  readonly bytes: number;
  readonly sha256: string;
}

const ASSETS: ReadonlyArray<Asset> = Object.values(manifest);
const BUCKET = "aceface-assets";
const GAME_DIR = path.join(import.meta.dirname, "..", "public/assets/game");
const ACCOUNT_VARIABLE = "CLOUDFLARE_ACCOUNT_ID";
const TOKEN_VARIABLE = "ASSETS_READ_TOKEN";

interface BucketAccess {
  readonly accountId: string;
  readonly token: string;
}

function bucketAccess(): BucketAccess {
  const accountId = process.env[ACCOUNT_VARIABLE];
  const token = process.env[TOKEN_VARIABLE];
  if (!accountId || !token) {
    throw new Error(
      `public/assets/game/ is missing files that assets.json lists. Set ${TOKEN_VARIABLE} and ${ACCOUNT_VARIABLE} to download them, as the README's Game assets section says.`,
    );
  }
  return { accountId, token };
}

function isIntact(content: Uint8Array, asset: Asset): boolean {
  return (
    content.length === asset.bytes &&
    createHash("sha256").update(content).digest("hex") === asset.sha256
  );
}

async function hasFile(asset: Asset, dir: string): Promise<boolean> {
  const stats = await stat(path.join(dir, asset.file), {
    throwIfNoEntry: false,
  });
  return stats?.size === asset.bytes;
}

async function download(
  asset: Asset,
  { accountId, token }: BucketAccess,
): Promise<Uint8Array> {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${BUCKET}/objects/${asset.file}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) {
    throw new Error(
      `Downloading ${asset.file} from the ${BUCKET} bucket answered ${response.status}`,
    );
  }
  const content = new Uint8Array(await response.arrayBuffer());
  if (!isIntact(content, asset)) {
    throw new Error(
      `${asset.file} in the ${BUCKET} bucket isn't the file assets.json lists`,
    );
  }
  return content;
}

/** Downloads what's missing from `dir`, and says how many files that was. */
export async function pullAssets(
  assets: ReadonlyArray<Asset> = ASSETS,
  dir: string = GAME_DIR,
): Promise<number> {
  const isPresent = await Promise.all(
    assets.map((asset) => hasFile(asset, dir)),
  );
  const missing = assets.filter((_, index) => isPresent[index] === false);
  if (missing.length === 0) {
    return 0;
  }
  const access = bucketAccess();
  await Promise.all(
    missing.map(async (asset) => {
      const content = await download(asset, access);
      const target = path.join(dir, asset.file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content);
    }),
  );
  return missing.length;
}

if (import.meta.main) {
  const count = await pullAssets();
  process.stdout.write(`Downloaded ${count} of ${ASSETS.length} files\n`);
}
