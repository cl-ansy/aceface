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

const SOUND_FILE = /^sounds\/(?<sound>.+)-\d+\.mp3$/;

/** Each sound's variations, as the paths `pathOf` gives. */
export function groupSounds<File extends string>(
  files: ReadonlyArray<File>,
  pathOf: (file: File) => string,
): SoundFiles<File> {
  const sounds: Record<string, Array<string>> = {};
  for (const file of files) {
    const sound = SOUND_FILE.exec(file)?.groups?.sound;
    if (sound !== undefined) {
      (sounds[sound] ??= []).push(pathOf(file));
    }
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
