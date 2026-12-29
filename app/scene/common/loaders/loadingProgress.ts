import { atom } from "jotai";

import { atomStore } from "@/state/store";

// Fixed sizes, not each response's Content-Length: headers arrive at different
// times, so a total built from them would grow mid-load and pull the bar back.
export const ASSET_BYTES = {
  "/assets/models/Blackjack.glb": 8_344_056,
  "/assets/models/Chips.glb": 388_612,
  "/assets/models/Roulette.glb": 12_197_204,
  "/assets/models/Lobby.glb": 578_796,
  "/assets/models/low-tables/BlackjackLow512.glb": 911_620,
  "/assets/models/low-tables/BlackjackLowFlat.glb": 108_240,
  "/assets/models/low-tables/BlackjackLowBaked512.glb": 272_128,
  "/assets/models/low-tables/BlackjackLowBaked1024.glb": 766_168,
  "/assets/models/low-tables/RouletteLow512.glb": 1_071_576,
  "/assets/models/low-tables/RouletteLowFlat.glb": 119_992,
  "/assets/models/low-tables/RouletteLowBaked512.glb": 314_340,
  "/assets/models/low-tables/RouletteLowBaked1024.glb": 869_716,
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
