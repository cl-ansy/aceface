import type { Material, Mesh } from "three";

import { FLAT_LOOK } from "@/scene/dev/looks/flat";
import type { Look } from "@/scene/dev/looks/look";
import { NEON_LOOK } from "@/scene/dev/looks/neon";
import { PAINTED_LOOK } from "@/scene/dev/looks/painted";
import { TOON_LOOK } from "@/scene/dev/looks/toon";

/** Every look the dev panel offers, in order. `pack` is the table as the models have it. */
export const LOOKS = {
  pack: null,
  flat: FLAT_LOOK,
  toon: TOON_LOOK,
  neon: NEON_LOOK,
  painted: PAINTED_LOOK,
} as const satisfies Readonly<Record<string, Look | null>>;

export type LookName = keyof typeof LOOKS;

function isLookName(name: string): name is LookName {
  return name in LOOKS;
}

export const LOOK_NAMES: ReadonlyArray<LookName> =
  Object.keys(LOOKS).filter(isLookName);

/** The material a look draws a mesh with: a new one, or for the pack the model's own. */
export function materialFor(
  look: Look | null,
  mesh: Mesh,
): Material | Array<Material> {
  return look === null ? mesh.material : look.createMaterial(mesh);
}
