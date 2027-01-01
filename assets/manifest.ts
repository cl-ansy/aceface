import { createHash } from "node:crypto";
import path from "node:path";

import manifest from "../assets.json" with { type: "json" };

export interface Asset {
  /** Its path under GAME_DIR, and its key in the bucket. */
  readonly file: string;
  readonly bytes: number;
  readonly sha256: string;
}

export const BUCKET = "aceface-assets";
export const GAME_DIR = path.join(
  import.meta.dirname,
  "..",
  "public/assets/game",
);
export const ASSETS: ReadonlyArray<Asset> = Object.values(manifest);

export function isIntact(content: Uint8Array, asset: Asset): boolean {
  return (
    content.length === asset.bytes &&
    createHash("sha256").update(content).digest("hex") === asset.sha256
  );
}
