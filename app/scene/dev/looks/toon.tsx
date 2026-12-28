import type { Material, MeshToonMaterialParameters } from "three";
import { DataTexture, MeshToonMaterial, RedFormat } from "three";

import KeyLight from "@/scene/dev/looks/KeyLight";
import type { Look } from "@/scene/dev/looks/look";
import { baseColorMap, forMesh } from "@/scene/dev/looks/look";
import type { TwoTone } from "@/scene/dev/looks/twoTone";
import {
  FELT_PRINT_MASK,
  glslColor,
  patchTwoToneShader,
  STOOL_FRAME_MASK,
  twoToneKey,
} from "@/scene/dev/looks/twoTone";

const FELT = "#17985a";
const SEAT = "#d8343f";
const STEEL = "#cfd8e6";
const FLOOR = "#2c3c73";
const ROOM = "#1f2a52";
const OUTLINE = "#120c1a";
const OUTLINE_WIDTH = 0.06;

const ZONE_COLORS: Readonly<Record<string, string>> = {
  TableRail: "#b8562a",
  TableArmrest: "#7a2f8a",
  TableMetal: "#f2c14e",
  TableTray: "#3a4270",
  TableBase: "#8a3b22",
};
const TWO_TONES: Readonly<Record<string, TwoTone>> = {
  TableFelt: {
    base: glslColor(FELT),
    // The print's own colours, brightened until its worn white is white again.
    ink: "min( vec3( 1.0 ), texel * 3.2 )",
    mask: FELT_PRINT_MASK,
  },
  BarStool: {
    base: glslColor(SEAT),
    ink: glslColor(STEEL),
    mask: STOOL_FRAME_MASK,
  },
};

// The key light's share by how far a surface faces it, from straight away to
// straight at it. The first two steps face away.
const LIGHT_STEPS = [64, 64, 153, 255];

// A surface facing the key light gets π in all, which draws its colour as written.
const AMBIENT_INTENSITY = 0.35 * Math.PI;
const KEY_INTENSITY = 0.65 * Math.PI;
const KEY_POSITION = [-14, 34, 16] as const;

function createLightSteps(): DataTexture {
  const steps = new DataTexture(
    new Uint8Array(LIGHT_STEPS),
    LIGHT_STEPS.length,
    1,
    RedFormat,
  );
  steps.needsUpdate = true;
  return steps;
}

function createToonMaterial(
  parameters: MeshToonMaterialParameters,
  tone: TwoTone | null = null,
): Material {
  const gradientMap = createLightSteps();
  const material = new MeshToonMaterial({
    ...parameters,
    gradientMap,
    toneMapped: false,
  });
  material.addEventListener("dispose", () => gradientMap.dispose());
  if (tone !== null) {
    material.onBeforeCompile = (shader) => {
      patchTwoToneShader(shader, tone);
    };
    material.customProgramCacheKey = () => `toon|${twoToneKey(tone)}`;
  }
  return material;
}

/** A cartoon: saturated colours lit in three steps, inside dark outlines. */
export const TOON_LOOK: Look = {
  label: "Toon",
  createMaterial(mesh) {
    if (mesh.name in TWO_TONES) {
      return createToonMaterial(
        { map: baseColorMap(mesh) },
        forMesh(TWO_TONES, mesh),
      );
    }
    return createToonMaterial({ color: forMesh(ZONE_COLORS, mesh) });
  },
  createFloorMaterial: () => createToonMaterial({ color: FLOOR }),
  roomColor: ROOM,
  lights: (
    <>
      <ambientLight intensity={AMBIENT_INTENSITY} />
      <KeyLight position={KEY_POSITION} intensity={KEY_INTENSITY} />
    </>
  ),
  outline: { color: OUTLINE, width: OUTLINE_WIDTH },
};
