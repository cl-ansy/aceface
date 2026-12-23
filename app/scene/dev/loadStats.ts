import StatsFailed from "@/scene/dev/StatsFailed";

/** A deploy replaces the chunk's file, so a page opened before it can't load Stats. */
export function loadStats() {
  return import("@/scene/dev/Stats").catch(() => ({ default: StatsFailed }));
}
