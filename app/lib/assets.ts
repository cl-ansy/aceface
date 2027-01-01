import manifest from "../../assets.json";

/** Where the built models, textures and sounds are served. */
export const ASSETS_URL = "/assets/game/";

/** The path a file is served at, which has its hash in it. */
export type AssetPath = `${typeof ASSETS_URL}${string}`;

/** The path of a file by its name in assets.json. */
export function assetPath(name: keyof typeof manifest): AssetPath {
  return `${ASSETS_URL}${manifest[name].file}`;
}

const sizes: ReadonlyMap<AssetPath, number> = new Map(
  Object.values(manifest).map(({ file, bytes }) => [
    `${ASSETS_URL}${file}` as const,
    bytes,
  ]),
);

export const ASSET_PATHS: ReadonlyArray<AssetPath> = [...sizes.keys()];

export function assetBytes(path: AssetPath): number {
  const bytes = sizes.get(path);
  if (bytes === undefined) {
    throw new Error(`assets.json has no ${path}`);
  }
  return bytes;
}
