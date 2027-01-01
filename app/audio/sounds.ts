import { assetPath } from "@/lib/assets";

import manifest from "../../assets.json";

type WithoutNumber<File extends string> =
  File extends `${infer Word}-${infer Rest}`
    ? Rest extends `${number}`
      ? Word
      : `${Word}-${WithoutNumber<Rest>}`
    : never;

/** The sound a file is a variation of, such as chip-land for sounds/chip-land-1.mp3. */
type SoundOf<File extends string> = File extends `sounds/${infer Variation}.mp3`
  ? WithoutNumber<Variation>
  : never;

type SoundFiles<File extends string> = Readonly<
  Record<SoundOf<File>, ReadonlyArray<string>>
>;

const SOUND_FILE = /^sounds\/(?<sound>.+)-(?<number>\d+)\.mp3$/;

/** Each sound's variations in number order, as the paths `pathOf` gives. */
export function groupSounds<File extends string>(
  files: ReadonlyArray<File>,
  pathOf: (file: File) => string,
): SoundFiles<File> {
  const variations = files
    .flatMap((file) => {
      const { sound, number } = SOUND_FILE.exec(file)?.groups ?? {};
      return sound === undefined
        ? []
        : [{ sound, number: Number(number), path: pathOf(file) }];
    })
    .toSorted((a, b) => a.number - b.number);
  const sounds: Record<string, Array<string>> = {};
  for (const { sound, path } of variations) {
    (sounds[sound] ??= []).push(path);
  }
  return sounds;
}

type AssetName = keyof typeof manifest;

export type SoundName = SoundOf<AssetName>;

function isAssetName(name: string): name is AssetName {
  return Object.hasOwn(manifest, name);
}

/** Every sound in assets.json. */
export const SOUND_FILES = groupSounds(
  Object.keys(manifest).filter(isAssetName),
  assetPath,
);
