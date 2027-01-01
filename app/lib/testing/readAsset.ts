import type { AssetPath } from "@/lib/assets";

const FILES = import.meta.glob<string>("/public/assets/game/**/*", {
  query: "?url&inline",
  import: "default",
});

/** A model's or a texture's bytes, from public/. */
export async function readAsset(
  path: AssetPath,
): Promise<Uint8Array<ArrayBuffer>> {
  const load = FILES[`/public${path}`];
  if (load === undefined) {
    throw new Error(`public${path} is missing. Run pnpm assets:pull.`);
  }
  const dataUrl = await load();
  const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  // A loop, since Uint8Array.from takes most of a second over a model's 13 MB.
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export async function readAssetText(path: AssetPath): Promise<string> {
  return new TextDecoder().decode(await readAsset(path));
}
