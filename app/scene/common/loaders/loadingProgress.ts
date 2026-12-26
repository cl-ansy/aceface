import { atom } from "jotai";

import { atomStore } from "@/state/store";

// Fixed sizes, not each response's Content-Length: headers arrive at different
// times, so a total built from them would grow mid-load and pull the bar back.
export const ASSET_BYTES = {
  "/assets/models/Blackjack.glb": 9_249_348,
  "/assets/models/Chips.glb": 699_684,
  "/assets/models/Roulette.glb": 14_416_380,
  "/assets/cards/cards.ktx2": 1_355_424,
  "/assets/chips/chips.ktx2": 2_749_225,
} as const;

export type AssetPath = keyof typeof ASSET_BYTES;

/** The files this page loads, which the loading bar counts. */
export const pageAssetsAtom = atom<ReadonlyArray<AssetPath>>([
  "/assets/models/Blackjack.glb",
  "/assets/models/Chips.glb",
  "/assets/cards/cards.ktx2",
  "/assets/chips/chips.ktx2",
]);

const loadedBytesAtom = atom<Readonly<Partial<Record<AssetPath, number>>>>({});

/** How much of the table's files has downloaded, from 0 to 100. */
export const loadingPercentageAtom = atom((get) => {
  const paths = get(pageAssetsAtom);
  const loadedBytes = get(loadedBytesAtom);
  const loaded = paths.reduce(
    (total, path) => total + (loadedBytes[path] ?? 0),
    0,
  );
  const size = paths.reduce((total, path) => total + ASSET_BYTES[path], 0);
  return (loaded / size) * 100;
});

/** Records how many of a file's bytes have arrived so far, not how many are new. */
export function recordLoadedBytes(path: AssetPath, bytes: number): void {
  atomStore.set(loadedBytesAtom, (loaded) => ({ ...loaded, [path]: bytes }));
}

export function resetLoadedBytes(): void {
  atomStore.set(loadedBytesAtom, {});
}
