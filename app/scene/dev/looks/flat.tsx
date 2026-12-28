import type { Material, MeshLambertMaterialParameters } from "three";
import { MeshLambertMaterial } from "three";

import { replaceChunk } from "@/scene/common/shaders/shaderSource";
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

// DESIGN.md's tokens.
const SURFACE = "#111111";
const SURFACE_RAISED = "#1c1c1c";
const LINE = "#2b2b2b";
const EDGE = "#6f6a61";
const ACCENT = "#dcb35c";

const ZONE_COLORS: Readonly<Record<string, string>> = {
  TableRail: LINE,
  TableArmrest: EDGE,
  TableMetal: ACCENT,
  TableTray: SURFACE,
  TableBase: LINE,
};
const TWO_TONES: Readonly<Record<string, TwoTone>> = {
  TableFelt: {
    base: glslColor(SURFACE_RAISED),
    ink: glslColor(ACCENT),
    mask: FELT_PRINT_MASK,
  },
  BarStool: {
    base: glslColor(LINE),
    ink: glslColor(EDGE),
    mask: STOOL_FRAME_MASK,
  },
};

// A surface facing the key light gets π in all, which draws its colour as written.
const AMBIENT_INTENSITY = 0.4 * Math.PI;
const KEY_INTENSITY = 0.6 * Math.PI;
const KEY_POSITION = [-8, 40, 14] as const;

/**
 * Shaded by the look's lights alone. Tone mapping would take these near-blacks
 * to black, and the environment would tint them.
 */
function createFlatMaterial(
  parameters: MeshLambertMaterialParameters,
  tone: TwoTone | null = null,
): Material {
  const material = new MeshLambertMaterial({
    ...parameters,
    toneMapped: false,
  });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = replaceChunk(
      shader.fragmentShader,
      "lights_fragment_maps",
      "",
    );
    if (tone !== null) {
      patchTwoToneShader(shader, tone);
    }
  };
  material.customProgramCacheKey = () =>
    `flat|${tone === null ? "" : twoToneKey(tone)}`;
  return material;
}

/** The tote board as a table: flat near-blacks, with gold line art. */
export const FLAT_LOOK: Look = {
  label: "Flat tote",
  createMaterial(mesh) {
    if (mesh.name in TWO_TONES) {
      return createFlatMaterial(
        { map: baseColorMap(mesh) },
        forMesh(TWO_TONES, mesh),
      );
    }
    return createFlatMaterial({ color: forMesh(ZONE_COLORS, mesh) });
  },
  createFloorMaterial: () => createFlatMaterial({ color: SURFACE }),
  roomColor: SURFACE,
  lights: (
    <>
      <ambientLight intensity={AMBIENT_INTENSITY} />
      <KeyLight position={KEY_POSITION} intensity={KEY_INTENSITY} />
    </>
  ),
};
