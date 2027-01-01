import { expect, expectTypeOf, it } from "vitest";

import { groupSounds, SOUND_FILES } from "@/audio/sounds";

import manifest from "../../assets.json";

function served(file: string): string {
  return `/served/${file}`;
}

it("lists a sound's variations in number order", () => {
  const sounds = groupSounds(
    ["sounds/knock-1.mp3", "sounds/knock-10.mp3", "sounds/knock-2.mp3"],
    served,
  );

  expect(sounds).toEqual({
    knock: [
      "/served/sounds/knock-1.mp3",
      "/served/sounds/knock-2.mp3",
      "/served/sounds/knock-10.mp3",
    ],
  });
});

it("keeps the hyphens in a sound's name", () => {
  const sounds = groupSounds(
    ["sounds/big-chip-land-1.mp3", "sounds/chip-land-1.mp3"],
    served,
  );

  expect(sounds).toEqual({
    "big-chip-land": ["/served/sounds/big-chip-land-1.mp3"],
    "chip-land": ["/served/sounds/chip-land-1.mp3"],
  });
});

it("leaves out files that aren't sounds", () => {
  const sounds = groupSounds(["cards/cards.json", "models/Chip-1.glb"], served);

  expect(sounds).toEqual({});
});

it("names only the sounds it was given in its type", () => {
  const sounds = groupSounds(
    ["models/Chip-1.glb", "sounds/chip-land-1.mp3", "sounds/knock-12.mp3"],
    served,
  );

  expectTypeOf<keyof typeof sounds>().toEqualTypeOf<"chip-land" | "knock">();
});

it("has a path for every sound in assets.json", () => {
  const listed = Object.keys(manifest).filter((name) =>
    name.startsWith("sounds/"),
  );

  expect(Object.values(SOUND_FILES).flat()).toHaveLength(listed.length);
});
