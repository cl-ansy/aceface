import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseEnv } from "node:util";

import manifest from "../assets.json" with { type: "json" };

export interface Asset {
  /** Its path under GAME_DIR, and its key in the bucket. */
  readonly file: string;
  readonly bytes: number;
  readonly sha256: string;
}

const ASSETS: ReadonlyArray<Asset> = Object.values(manifest);
const BUCKET = "aceface-assets";
const REPO_ROOT = path.join(import.meta.dirname, "..");
const GAME_DIR = path.join(REPO_ROOT, "public/assets/game");
const ENV_FILE = path.join(REPO_ROOT, ".env.local");
const ACCOUNT_VARIABLE = "CLOUDFLARE_ACCOUNT_ID";
const TOKEN_VARIABLE = "ASSETS_READ_TOKEN";
const OK = 200;
const VISIBLE_ASCII = /^[!-~]+$/;

interface BucketAccess {
  readonly accountId: string;
  readonly token: string;
}

interface EnvFile {
  readonly values: NodeJS.Dict<string>;
  /** Why a file that's there couldn't be read, as in an agent's sandbox. */
  readonly failureCode?: string;
}

async function readEnvFile(file: string): Promise<EnvFile> {
  try {
    return { values: parseEnv(await readFile(file, "utf8")) };
  } catch (error) {
    const code =
      error instanceof Error && "code" in error
        ? String(error.code)
        : "UNKNOWN";
    return code === "ENOENT"
      ? { values: {} }
      : { values: {}, failureCode: code };
  }
}

async function bucketAccess(
  missing: ReadonlyArray<Asset>,
  envFile: string,
): Promise<BucketAccess> {
  let accountId = process.env[ACCOUNT_VARIABLE]?.trim();
  let token = process.env[TOKEN_VARIABLE]?.trim();
  let unreadable = "";
  if (!accountId || !token) {
    const { values, failureCode } = await readEnvFile(envFile);
    if (failureCode !== undefined) {
      unreadable = ` .env.local is there but couldn't be read (${failureCode}).`;
    }
    accountId ||= values[ACCOUNT_VARIABLE]?.trim();
    token ||= values[TOKEN_VARIABLE]?.trim();
  }
  if (!accountId || !token) {
    throw new Error(
      `These files in public/assets/game/ are missing or the wrong size for assets.json: ${missing.map(({ file }) => file).join(", ")}. To download them, set ${TOKEN_VARIABLE} and ${ACCOUNT_VARIABLE}, or put both in .env.local at the repo root, as the README's Game assets section says.${unreadable}`,
    );
  }
  // fetch's error for a header it can't send has the whole header in it.
  if (!VISIBLE_ASCII.test(token)) {
    throw new Error(
      `${TOKEN_VARIABLE} has a space, a line break or another character a token can't have. Set it again.`,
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

async function requestAsset(
  asset: Asset,
  { accountId, token }: BucketAccess,
): Promise<{ readonly status: number; readonly content: Uint8Array }> {
  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${BUCKET}/objects/${asset.file}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return {
      status: response.status,
      content: new Uint8Array(await response.arrayBuffer()),
    };
  } catch (error) {
    throw new Error(
      `Could not download ${asset.file} from the ${BUCKET} bucket`,
      { cause: error },
    );
  }
}

async function download(
  asset: Asset,
  access: BucketAccess,
): Promise<Uint8Array> {
  const { status, content } = await requestAsset(asset, access);
  if (status !== OK) {
    throw new Error(
      `Downloading ${asset.file} from the ${BUCKET} bucket answered ${status}`,
    );
  }
  if (!isIntact(content, asset)) {
    throw new Error(
      `${asset.file} in the ${BUCKET} bucket isn't the file assets.json lists`,
    );
  }
  return content;
}

/** Writes a file whole, since another pull or a test can be reading it. */
async function writeWhole(target: string, content: Uint8Array): Promise<void> {
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, content);
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/** Downloads what's missing from `dir`, and says how many files that was. */
export async function pullAssets(
  assets: ReadonlyArray<Asset> = ASSETS,
  dir: string = GAME_DIR,
  envFile: string = ENV_FILE,
): Promise<number> {
  const isPresent = await Promise.all(
    assets.map((asset) => hasFile(asset, dir)),
  );
  const missing = assets.filter((_, index) => isPresent[index] === false);
  if (missing.length === 0) {
    return 0;
  }
  const access = await bucketAccess(missing, envFile);
  await Promise.all(
    missing.map(async (asset) => {
      const content = await download(asset, access);
      await writeWhole(path.join(dir, asset.file), content);
    }),
  );
  return missing.length;
}

if (import.meta.main) {
  const count = await pullAssets();
  process.stdout.write(`Downloaded ${count} of ${ASSETS.length} files\n`);
}
