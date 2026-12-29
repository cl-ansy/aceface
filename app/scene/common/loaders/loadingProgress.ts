import { atom } from "jotai";

import { atomStore } from "@/state/store";

// Fixed sizes, not each response's Content-Length: headers arrive at different
// times, so a total built from them would grow mid-load and pull the bar back.
export const ASSET_BYTES = {
  "/assets/models/Blackjack.glb": 8_343_660,
  "/assets/models/Chips.glb": 388_612,
  "/assets/models/Roulette.glb": 12_197_492,
  "/assets/models/Room.glb": 1_402_336,
  "/assets/models/low-tables/BlackjackLowBaked1024.glb": 675_516,
  "/assets/models/low-tables/RouletteLowBaked1024.glb": 797_332,
  "/assets/cards/cards.ktx2": 1_355_424,
  "/assets/chips/chips.ktx2": 1_667_978,
} as const;

export type AssetPath = keyof typeof ASSET_BYTES;

export const BLACKJACK_ASSETS: ReadonlyArray<AssetPath> = [
  "/assets/models/Blackjack.glb",
  "/assets/models/Chips.glb",
  "/assets/cards/cards.ktx2",
  "/assets/chips/chips.ktx2",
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
