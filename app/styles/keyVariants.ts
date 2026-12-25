/** Every color of key, one per role. */
export const KEY_VARIANTS = [
  "hit",
  "stand",
  "double",
  "split",
  "main",
  "side",
] as const;

export type KeyVariant = (typeof KEY_VARIANTS)[number];
