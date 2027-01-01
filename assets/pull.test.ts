import { createHash } from "node:crypto";
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { inspect } from "node:util";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Asset } from "./pull.ts";
import { pullAssets } from "./pull.ts";

const CONTENT = "a model";
const ASSET: Asset = {
  file: "models/Table.0123456789ab.glb",
  bytes: CONTENT.length,
  sha256: createHash("sha256").update(CONTENT).digest("hex"),
};

let dir: string;
let envFile: string;
let root: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "assets-pull-"));
  root = await mkdtemp(path.join(tmpdir(), "assets-root-"));
  envFile = path.join(root, ".env.local");
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "an-account");
  vi.stubEnv("ASSETS_READ_TOKEN", "a-token");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true });
  await rm(root, { recursive: true });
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

function unsetVariables(): void {
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", undefined);
  vi.stubEnv("ASSETS_READ_TOKEN", undefined);
}

async function writeEnvFile(token: string): Promise<void> {
  await writeFile(
    envFile,
    `CLOUDFLARE_ACCOUNT_ID=a-file-account\nASSETS_READ_TOKEN=${token}\n`,
  );
}

function readAsset(): Promise<string> {
  return readFile(path.join(dir, ASSET.file), "utf8");
}

it("makes no request for a file that's there", async () => {
  const fetched = serve(CONTENT);
  await writeAsset(CONTENT);

  await pullAssets([ASSET], dir, envFile);

  expect(fetched).not.toHaveBeenCalled();
});

it("needs no variables when every file is there", async () => {
  unsetVariables();
  await writeAsset(CONTENT);

  await expect(pullAssets([ASSET], dir, envFile)).resolves.toBe(0);
});

it("writes a missing file", async () => {
  serve(CONTENT);

  await pullAssets([ASSET], dir, envFile);

  await expect(readAsset()).resolves.toBe(CONTENT);
});

it("replaces a file of the wrong size", async () => {
  serve(CONTENT);
  await writeAsset("half");

  await pullAssets([ASSET], dir, envFile);

  await expect(readAsset()).resolves.toBe(CONTENT);
});

it("asks the bucket for the file with the token", async () => {
  const fetched = serve(CONTENT);

  await pullAssets([ASSET], dir, envFile);

  expect(fetched).toHaveBeenCalledExactlyOnceWith(
    "https://api.cloudflare.com/client/v4/accounts/an-account/r2/buckets/aceface-assets/objects/models/Table.0123456789ab.glb",
    { headers: { Authorization: "Bearer a-token" } },
  );
});

it("leaves the line break after a pasted token out of the header", async () => {
  vi.stubEnv("ASSETS_READ_TOKEN", "a-token\n");
  const fetched = serve(CONTENT);

  await pullAssets([ASSET], dir, envFile);

  expect(fetched).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
    headers: { Authorization: "Bearer a-token" },
  });
});

it("leaves the line break after a pasted account id out of the address", async () => {
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "an-account\n");
  const fetched = serve(CONTENT);

  await pullAssets([ASSET], dir, envFile);

  expect(fetched).toHaveBeenCalledExactlyOnceWith(
    expect.stringContaining("/accounts/an-account/r2/"),
    expect.anything(),
  );
});

it.each([
  ["hash", "b model"],
  ["size", "a longer model"],
])("refuses a file with the wrong %s", async (_what, body) => {
  serve(body);

  await expect(pullAssets([ASSET], dir, envFile)).rejects.toThrow(
    "isn't the file assets.json lists",
  );
});

it("writes nothing it refuses", async () => {
  serve("b model");

  await pullAssets([ASSET], dir, envFile).catch(() => undefined);

  await expect(readdir(dir)).resolves.toEqual([]);
});

it("fails with the status the bucket answers", async () => {
  serve("", 403);

  await expect(pullAssets([ASSET], dir, envFile)).rejects.toThrow(
    "answered 403",
  );
});

it("names the file a network failure stopped", async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed")));

  await expect(pullAssets([ASSET], dir, envFile)).rejects.toThrow(
    `Could not download ${ASSET.file}`,
  );
});

it("keeps what failed in the network as the cause", async () => {
  const failure = new TypeError("fetch failed");
  vi.stubGlobal("fetch", () => Promise.reject(failure));

  await expect(pullAssets([ASSET], dir, envFile)).rejects.toMatchObject({
    cause: failure,
  });
});

it("leaves the old file whole for whoever is reading it", async () => {
  serve(CONTENT);
  await writeAsset("half");
  const reader = await open(path.join(dir, ASSET.file));

  await pullAssets([ASSET], dir, envFile);

  const read = await reader.readFile("utf8");
  await reader.close();
  expect(read).toBe("half");
});

it("leaves no temporary file when it can't write", async () => {
  serve(CONTENT);
  await mkdir(path.join(dir, ASSET.file), { recursive: true });

  await pullAssets([ASSET], dir, envFile).catch(() => undefined);

  await expect(readdir(path.join(dir, "models"))).resolves.toEqual([
    path.basename(ASSET.file),
  ]);
});

it.each(["SEKRET\nTAIL", "SEKRET TAIL", "SEKRET\u0007", "SEKRET\u2013TAIL"])(
  "refuses the token %j without printing it",
  async (token) => {
    vi.stubEnv("ASSETS_READ_TOKEN", token);

    const error = await pullAssets([ASSET], dir, envFile).catch(
      (error_: unknown) => error_,
    );

    expect(inspect(error)).toMatch(
      /^(?!.*SEKRET)Error: ASSETS_READ_TOKEN has a space/s,
    );
  },
);

it("names a file of the wrong size when it can't download it", async () => {
  vi.stubEnv("ASSETS_READ_TOKEN", undefined);
  await writeAsset("half");

  await expect(pullAssets([ASSET], dir, envFile)).rejects.toThrow(
    `missing or the wrong size for assets.json: ${ASSET.file}.`,
  );
});

it.each(["CLOUDFLARE_ACCOUNT_ID", "ASSETS_READ_TOKEN"])(
  "says what to set when a file is missing without %s",
  async (variable) => {
    vi.stubEnv(variable, undefined);

    await expect(pullAssets([ASSET], dir, envFile)).rejects.toThrow(
      `To download them, set ASSETS_READ_TOKEN and CLOUDFLARE_ACCOUNT_ID, or put both in .env.local at the repo root, as the README's Game assets section says.`,
    );
  },
);

it("takes both values from .env.local", async () => {
  unsetVariables();
  await writeEnvFile("a-file-token");
  const fetched = serve(CONTENT);

  await pullAssets([ASSET], dir, envFile);

  expect(fetched).toHaveBeenCalledExactlyOnceWith(
    expect.stringContaining("/accounts/a-file-account/r2/"),
    { headers: { Authorization: "Bearer a-file-token" } },
  );
});

it("takes the environment's value over the file's", async () => {
  vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", undefined);
  await writeEnvFile("a-file-token");
  const fetched = serve(CONTENT);

  await pullAssets([ASSET], dir, envFile);

  expect(fetched).toHaveBeenCalledExactlyOnceWith(
    expect.stringContaining("/accounts/a-file-account/r2/"),
    { headers: { Authorization: "Bearer a-token" } },
  );
});

it("refuses the file's malformed token without printing it", async () => {
  unsetVariables();
  await writeEnvFile("SEKRET TAIL");

  const error = await pullAssets([ASSET], dir, envFile).catch(
    (error_: unknown) => error_,
  );

  expect(inspect(error)).toMatch(
    /^(?!.*SEKRET)Error: ASSETS_READ_TOKEN has a space/s,
  );
});

it("says what to set when .env.local is the example with nothing filled in", async () => {
  unsetVariables();
  await copyFile(path.join(import.meta.dirname, "..", ".env.example"), envFile);

  await expect(pullAssets([ASSET], dir, envFile)).rejects.toThrow(
    `missing or the wrong size for assets.json: ${ASSET.file}. To download them, set ASSETS_READ_TOKEN and CLOUDFLARE_ACCOUNT_ID`,
  );
});

it("says what to set when .env.local can't be read", async () => {
  unsetVariables();
  await writeEnvFile("a-file-token");
  await chmod(envFile, 0o000);

  await expect(pullAssets([ASSET], dir, envFile)).rejects.toThrow(
    "To download them, set ASSETS_READ_TOKEN and CLOUDFLARE_ACCOUNT_ID",
  );
});

it("says why it couldn't read an .env.local that's there", async () => {
  unsetVariables();
  await mkdir(envFile);

  await expect(pullAssets([ASSET], dir, envFile)).rejects.toThrow(
    ".env.local is there but couldn't be read (EISDIR).",
  );
});

it("doesn't say a missing .env.local is there", async () => {
  unsetVariables();

  await expect(pullAssets([ASSET], dir, envFile)).rejects.toThrow(
    /section says\.$/,
  );
});
