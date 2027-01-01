import { atom } from "jotai";

import type { AssetPath } from "@/lib/assets";
import { assetBytes, assetPath } from "@/lib/assets";
import { atomStore } from "@/state/store";

export const BLACKJACK_ASSETS: ReadonlyArray<AssetPath> = [
  assetPath("models/Blackjack.glb"),
  assetPath("models/Chips.glb"),
  assetPath("cards/cards.ktx2"),
  assetPath("chips/chips.ktx2"),
];

/** The files the open table loads, which the loading bar counts. */
export const pageAssetsAtom = atom(BLACKJACK_ASSETS);

const loadedBytesAtom = atom<Readonly<Partial<Record<AssetPath, number>>>>({});

/** How much of the table's files has downloaded, from 0 to 100. */
export const loadingPercentageAtom = atom((get) => {
  const paths = get(pageAssetsAtom);
  const loadedBytes = get(loadedBytesAtom);
  const loaded = paths.reduce(
    (total, path) => total + (loadedBytes[path] ?? 0),
    0,
  );
  // Sizes from assets.json, not each response's Content-Length: headers arrive
  // at different times, so a total built from them would grow mid-load and pull
  // the bar back.
  const size = paths.reduce((total, path) => total + assetBytes(path), 0);
  return (loaded / size) * 100;
});

/** Records how many of a file's bytes have arrived so far, not how many are new. */
export function recordLoadedBytes(path: AssetPath, bytes: number): void {
  atomStore.set(loadedBytesAtom, (loaded) => ({ ...loaded, [path]: bytes }));
}

export function resetLoadedBytes(): void {
  atomStore.set(loadedBytesAtom, {});
}
